import { isAgentGroup, AGENT_GROUP_TITLE } from '@agentic-workstation/browser-protocol/protocol'
import type { TabInfo } from '@agentic-workstation/browser-protocol/protocol'

import { restoredGroups } from './agent-state.utils'
import type { AgentStore } from './agent-store'
import { closeQuietly } from './quiet-tabs'
import { idsOf, urlOf, openTab, joinGroup, liveGroup, ungroupTabs } from './tabs'

/**
 * Общая группа вкладок ИИ (ADR 0273): одна в профиле Chrome на все разговоры, проверки заданий и
 * обе IDE. Всё, что ищет, заводит и разбирает группы, идёт по одному: два агента, открывшие
 * вкладки разом, иначе завели бы две.
 */
export class AgentGroup {
  private line: Promise<unknown> = Promise.resolve()

  constructor(private readonly store: AgentStore) {}

  /** Общая группа сейчас; закрыта или ещё не заводилась - null. */
  live(): Promise<chrome.tabGroups.TabGroup | null> {
    return liveGroup(this.store.state.group?.id ?? null)
  }

  /** Новая вкладка в общей группе; remember записывает её до того, как откроется следующая. */
  open(
    options: { url: string; keep: boolean },
    remember: (tab: TabInfo, groupId: number) => void,
  ): Promise<{ tab: TabInfo; groupId: number }> {
    return this.inLine(async () => {
      const opened = await openTab(options, await this.shared())

      remember(opened.tab, opened.groupId)
      await this.remember(opened.groupId)

      return opened
    })
  }

  /** Chrome стартовал: группы прошлого запуска, которые он уже вернул, - убрать. */
  browserStarted(): Promise<void> {
    return this.inLine(async () => this.clearRestored(await chrome.tabGroups.query({})))
  }

  /** Группа появилась или поменялась: Chrome вернул прежнюю или человек переименовал общую. */
  async seen(group: chrome.tabGroups.TabGroup): Promise<void> {
    await this.store.ready

    if (this.store.state.group?.id === group.id) await this.remember(group.id)
    if (this.store.restored()) await this.inLine(() => this.clearRestored([group]))
  }

  /**
   * Двух групп не остаётся: вкладки агентов из второй общей переезжают в первую, а группа, где их
   * нет, распускается - вкладки человека в ней остаются открытыми. Прежние группы «AW · проект» с
   * живыми вкладками не трогаются: их держит IDE прежней сборки, и переехавшую вкладку она сочла
   * бы унесённой человеком. Они уходят вместе со своими вкладками.
   */
  merge(): Promise<void> {
    return this.inLine(async () => {
      await this.clearRestored(await chrome.tabGroups.query({}))

      const own = this.store.own()
      const isOwn = (id: number) => own.has(id)
      const known = await this.live()
      const groups = await Promise.all(
        (await chrome.tabGroups.query({}))
          .filter((group) => isAgentGroup(group) && group.id !== known?.id)
          .map(async (group) => ({
            group,
            ids: idsOf(await chrome.tabs.query({ groupId: group.id })),
          })),
      )
      const isCommon = ({ group, ids }: (typeof groups)[number]) =>
        group.title === AGENT_GROUP_TITLE && ids.some(isOwn)
      const main = known ?? groups.find(isCommon)?.group

      if (main && !known) await this.remember(main.id)

      for (const found of groups) {
        if (found.group.id === main?.id) continue

        const [first, ...rest] = found.ids.filter(isOwn)

        if (main && first !== undefined && isCommon(found)) {
          await joinGroup(main, [first, ...rest])
          for (const id of [first, ...rest]) Object.assign(own.get(id) ?? {}, { groupId: main.id })
          await ungroupTabs(found.ids.filter((id) => !isOwn(id)))
        } else if (first === undefined) await ungroupTabs(found.ids)
      }

      await this.store.save()
    })
  }

  /** Вкладки агентов прошлого запуска Chrome - закрыть, вкладки человека - вывести из группы. */
  private async clearRestored(groups: readonly chrome.tabGroups.TabGroup[]): Promise<void> {
    const traces = this.store.restored()

    if (!traces) return

    for (const { id } of restoredGroups(groups, traces.group)) {
      const own = this.store.own()
      const old = (await chrome.tabs.query({ groupId: id })).filter((tab) => !own.has(tab.id ?? -1))
      const ours = old.filter((tab) => traces.urls.has(urlOf(tab)))

      await closeQuietly(idsOf(ours), this.store.hidden())

      // Восстановленная группа, которую уже заняли новые вкладки агентов, остаётся общей.
      if (this.store.state.group?.id !== id) {
        await ungroupTabs(idsOf(old.filter((tab) => !ours.includes(tab))))
      }
    }
  }

  /**
   * Группа для новой вкладки: та, что помним, а её нет - найденная по имени (её завела IDE через
   * прежнюю сборку расширения, потерялось хранилище). Прежняя «AW · проект» становится общей: имя
   * меняется, id - нет.
   */
  private async shared(): Promise<chrome.tabGroups.TabGroup | null> {
    const known = await this.live()

    if (known) return known

    const groups = (await chrome.tabGroups.query({})).filter(isAgentGroup)
    const found = groups.find((group) => group.title === AGENT_GROUP_TITLE) ?? groups[0]

    if (!found || found.title === AGENT_GROUP_TITLE) return found ?? null

    return (await chrome.tabGroups.update(found.id, { title: AGENT_GROUP_TITLE })) ?? found
  }

  private async remember(groupId: number): Promise<void> {
    const group = await liveGroup(groupId)

    this.store.state.group = group && {
      id: group.id,
      title: group.title ?? '',
      color: group.color,
    }
    await this.store.save()
  }

  private inLine<T>(work: () => Promise<T>): Promise<T> {
    const turn = this.line.then(() => this.store.ready).then(work)

    this.line = turn.catch(() => undefined)

    return turn
  }
}
