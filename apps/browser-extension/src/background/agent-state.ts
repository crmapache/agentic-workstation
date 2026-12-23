import { HOST_CHANNELS } from '@agentic-workstation/browser-protocol/protocol'
import type {
  TabInfo,
  TabOwner,
  HostChannel,
  SessionSummary,
} from '@agentic-workstation/browser-protocol/protocol'

import { AgentGroup } from './agent-group'
import { orphanTabs, expiredTabs } from './agent-state.utils'
import type { OrphanAction } from './agent-state.utils'
import { AgentStore } from './agent-store'
import { closeQuietly } from './quiet-tabs'

/**
 * Сколько ждать IDE, которая пропала (упала, вышла, перезапускается). Dev перезапускается за
 * секунды; не вернулась за минуту - её вкладки агента закрываются, иначе они остались бы в
 * группе навсегда.
 */
export const ORPHAN_MS = 60_000

/** Что вкладкам агентов нужно от отладчика и рамки. */
export type TabHands = {
  /** Отпустить вкладки IDE, которых она больше не держит: отладчик и рамка уходят. */
  release: (channel: HostChannel, keep: ReadonlySet<number>) => Promise<void>
  /** Вкладку сейчас закроют: «Покинуть сайт?» её не остановит. */
  readyToClose: (tabId: number) => Promise<void>
}

/**
 * Вкладки агентов каждой IDE (ADR 0040, 0273): чьи они, скрытые ли, оставлены ли человеку. IDE,
 * которая вернулась, присылает сводку сессий - вкладки агента прежних связей, которых в ней нет,
 * закрываются (IDE упала и поднялась без них). IDE, которая не вернулась за ORPHAN_MS, - тоже. Где
 * вкладки стоят, знает AgentGroup.
 */
export class AgentTabs {
  readonly group: AgentGroup
  private readonly store = new AgentStore()
  /** Номер связи с IDE в этом сервис-воркере; вкладки из хранилища - нулевой связи. */
  private readonly generation: Record<HostChannel, number> = { installed: 0, dev: 0 }
  private readonly sweepPending = new Set<HostChannel>()
  private readonly timers = new Map<HostChannel, ReturnType<typeof setTimeout>>()

  constructor(private readonly hands: TabHands) {
    this.group = new AgentGroup(this.store)
    void this.store.ready.then(() => {
      // IDE может и не прийти: тогда вкладки прошлых связей уходят по сроку.
      for (const channel of HOST_CHANNELS) {
        if (Object.keys(this.tabsOf(channel)).length) this.scheduleOrphans(channel)
      }
    })
  }

  /** Новая вкладка агента в общей группе; hidden - вкладка проверки задания. */
  open(
    channel: HostChannel,
    { url, hidden }: { url: string; hidden: boolean },
  ): Promise<{ tab: TabInfo; groupId: number }> {
    return this.group.open({ url, keep: hidden }, (tab, groupId) => {
      this.tabsOf(channel)[tab.tabId] = {
        groupId,
        url: tab.url,
        generation: this.generation[channel],
        ...(hidden && { hidden: true }),
      }
    })
  }

  /** Агент оставил вкладку человеку (owner) или снова в ней работает (null). */
  async leave(channel: HostChannel, tabId: number, owner: TabOwner | null): Promise<void> {
    await this.store.ready

    const tab = this.tabsOf(channel)[tabId]

    if (!tab) return

    if (owner) tab.left = { owner, at: Date.now() }
    else delete tab.left

    // Заполненную форму Chrome не должен выгрузить из памяти, пока она ждёт человека.
    await chrome.tabs.update(tabId, { autoDiscardable: !owner }).catch(() => undefined)
    await this.store.save()
  }

  /** Закрыть вкладки агента так, чтобы скрытые не стали активными. */
  async close(tabIds: readonly number[]): Promise<void> {
    await Promise.all(tabIds.map((tabId) => this.hands.readyToClose(tabId)))
    await closeQuietly(tabIds, await this.hidden())
    await this.closed(tabIds)
  }

  /** Вкладки проверок заданий обеих IDE. */
  async hidden(): Promise<Set<number>> {
    await this.store.ready

    return this.store.hidden()
  }

  /** Что IDE нужно знать поверх списка вкладок: общая группа и её вкладки, оставленные человеку. */
  async marks(channel: HostChannel): Promise<{
    agentGroupId: number | null
    ownerOf: (tabId: number) => TabOwner | undefined
  }> {
    await this.store.ready

    return {
      agentGroupId: (await this.group.live())?.id ?? null,
      ownerOf: (tabId) => this.tabsOf(channel)[tabId]?.left?.owner,
    }
  }

  async closed(tabIds: readonly number[]): Promise<void> {
    await this.store.ready

    let changed = false

    for (const channel of HOST_CHANNELS) {
      const tabs = this.tabsOf(channel)

      for (const tabId of tabIds) {
        changed ||= tabId in tabs
        delete tabs[tabId]
      }
    }

    if (changed) await this.store.save()
  }

  async urlChanged(tabId: number, url: string): Promise<void> {
    await this.store.ready

    const tab = this.store.own().get(tabId)

    if (tab && tab.url !== url) {
      tab.url = url
      await this.store.save()
    }
  }

  /** IDE ответила на hello: ждать её больше не надо, первая сводка сессий решит судьбу вкладок. */
  welcome(channel: HostChannel): void {
    clearTimeout(this.timers.get(channel))
    this.timers.delete(channel)
    this.generation[channel] += 1
    this.sweepPending.add(channel)
  }

  /** IDE пропала: её вкладки ждут её ORPHAN_MS. */
  gone(channel: HostChannel): void {
    this.sweepPending.delete(channel)
    this.scheduleOrphans(channel)
  }

  /** Сводка сессий IDE. Первая после связи - список того, что IDE ещё держит. */
  async sessions(channel: HostChannel, sessions: readonly SessionSummary[]): Promise<void> {
    if (!this.sweepPending.delete(channel)) return

    await this.sweep(channel, new Set(sessions.flatMap((session) => session.tabIds)))
  }

  /** Оставленные человеку вкладки, к которым он сутки не подходил, - закрыть. */
  async expireLeft(): Promise<void> {
    await this.store.ready
    await this.drop(expiredTabs(this.store.state, await chrome.tabs.query({}), Date.now()))
  }

  /** Chrome стартовал (runtime.onStartup): прежние вкладки и группы - убрать. */
  async browserStarted(): Promise<void> {
    await this.store.ready
    this.store.chromeStarted()
    await this.store.save()
    await this.group.browserStarted()
  }

  private tabsOf(channel: HostChannel) {
    return this.store.state[channel].tabs
  }

  private scheduleOrphans(channel: HostChannel): void {
    clearTimeout(this.timers.get(channel))
    this.timers.set(
      channel,
      setTimeout(() => {
        this.timers.delete(channel)
        void this.sweep(channel, new Set(), Number.POSITIVE_INFINITY)
      }, ORPHAN_MS),
    )
  }

  /** Вкладки агента прежних связей, которых IDE не держит: свои в группе - закрыть, прочие - отпустить. */
  private async sweep(
    channel: HostChannel,
    held: ReadonlySet<number>,
    generation = this.generation[channel],
  ): Promise<void> {
    await this.store.ready

    const live = new Map(
      (await chrome.tabs.query({})).flatMap((tab) =>
        tab.id === undefined ? [] : [[tab.id, tab.groupId] as const],
      ),
    )
    const missing = Object.keys(this.tabsOf(channel))
      .map(Number)
      .filter((id) => !live.has(id))

    await this.drop(orphanTabs(this.store.state[channel], held, generation, live))
    await this.closed(missing)
    await this.hands.release(channel, held)
    await this.group.merge()
  }

  private async drop(actions: readonly OrphanAction[]): Promise<void> {
    await this.close(actions.filter((action) => action.close).map((action) => action.tabId))
    await this.closed(actions.map((action) => action.tabId))
  }
}
