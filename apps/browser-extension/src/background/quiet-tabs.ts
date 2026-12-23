/**
 * Вкладки проверок заданий не должны стать активными (ADR 0241, 0273): Teams, решив, что его
 * смотрят, отметит чат прочитанным. В общей группе они стоят рядом с вкладками агентов, а Chrome,
 * закрывая активную вкладку, показывает соседнюю. Поэтому расширение само решает, куда уйти.
 */

type Tab = Pick<chrome.tabs.Tab, 'id' | 'windowId' | 'lastAccessed'>

/**
 * Куда перейти в окне вместо закрываемой или скрытой вкладки: туда, где человек был последним.
 * Остались одни скрытые - blank: показать нечего, кроме пустой. Не осталось никого - null: окно
 * закроется само.
 */
const nextTab = (
  tabs: readonly Tab[],
  windowId: number,
  closing: ReadonlySet<number>,
  hidden: ReadonlySet<number>,
): number | 'blank' | null => {
  const staying = tabs.filter(
    (tab) => tab.windowId === windowId && tab.id !== undefined && !closing.has(tab.id),
  )
  const [best] = staying
    .filter((tab) => !hidden.has(tab.id ?? -1))
    .sort((a, b) => (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0))

  return best?.id ?? (staying.length ? 'blank' : null)
}

const show = async (next: number | 'blank' | null, windowId: number): Promise<void> => {
  if (next === 'blank') await chrome.tabs.create({ windowId, active: true })
  else if (next !== null) await chrome.tabs.update(next, { active: true })
}

/** Закрыть вкладки агента; уже закрытые не считаются ошибкой. */
export const closeQuietly = async (
  tabIds: readonly number[],
  hidden: ReadonlySet<number>,
): Promise<void> => {
  if (!tabIds.length) return

  const closing = new Set(tabIds)
  const tabs = await chrome.tabs.query({})

  for (const tab of tabs) {
    if (!tab.active || tab.id === undefined || !closing.has(tab.id)) continue

    await show(nextTab(tabs, tab.windowId, closing, hidden), tab.windowId).catch(() => undefined)
  }

  await Promise.allSettled(tabIds.map((tabId) => chrome.tabs.remove(tabId)))
}

type Placed = Pick<chrome.tabs.Tab, 'id' | 'index' | 'active' | 'groupId'>

/**
 * Какую вкладку окна Chrome покажет, если закрыть активную: следующую в её группе, а нет такой -
 * соседнюю справа, потом слева; свёрнутые группы он пропускает.
 */
const successorOf = (tabs: readonly Placed[], collapsed: ReadonlySet<number>): number | null => {
  const row = [...tabs].sort((a, b) => a.index - b.index)
  const at = row.findIndex((tab) => tab.active)
  const active = row[at]

  if (!active) return null

  const right = row.slice(at + 1)
  const left = row.slice(0, at).reverse()
  const isMate = (tab: Placed) => active.groupId >= 0 && tab.groupId === active.groupId
  const isOpen = (tab: Placed) => !collapsed.has(tab.groupId)
  const next =
    right.find(isMate) ?? left.find(isMate) ?? right.find(isOpen) ?? left.find(isOpen) ?? null

  return next?.id ?? null
}

/**
 * Сторож активных вкладок. Человек закрывает свою вкладку, а рядом стоит скрытая: Chrome показал
 * бы её, и страница увидела бы это раньше, чем расширение успеет ответить. Поэтому активной
 * вкладке, чья соседка скрыта, заранее назначается та, что её «открыла» (openerTabId), - к ней Chrome
 * и возвращается. Показал всё же скрытую (назначить было некого, вкладку унесли в другое окно) -
 * сторож сразу уводит с неё. Человек открыл скрытую сам - прежняя активная на месте, и его выбор не
 * трогают.
 */
export class HiddenTabsGuard {
  /** Активная вкладка каждого окна - чтобы знать, какая была до новой. */
  private readonly active = new Map<number, number>()

  constructor(private readonly hidden: () => Promise<ReadonlySet<number>>) {
    void chrome.tabs.query({ active: true }).then((tabs) => {
      for (const { id, windowId } of tabs) {
        if (id !== undefined && !this.active.has(windowId)) this.active.set(windowId, id)
      }
    })
  }

  async activated({ tabId, windowId }: { tabId: number; windowId: number }): Promise<void> {
    const before = this.active.get(windowId)

    this.active.set(windowId, tabId)

    const hidden = await this.hidden()

    if (!hidden.has(tabId)) return this.shield(windowId)
    if (before === undefined || before === tabId) return

    const left = await chrome.tabs.get(before).catch(() => null)

    if (left?.windowId === windowId) return

    const tabs = await chrome.tabs.query({ windowId })

    await show(nextTab(tabs, windowId, new Set([tabId]), hidden) ?? 'blank', windowId)
  }

  /** Полоса вкладок поменялась (открыли, закрыли, передвинули, развернули группу) - проверить соседей. */
  async shieldAll(): Promise<void> {
    if (!(await this.hidden()).size) return

    const windows = new Set((await chrome.tabs.query({ active: true })).map((tab) => tab.windowId))

    await Promise.all([...windows].map((windowId) => this.shield(windowId)))
  }

  private async shield(windowId: number): Promise<void> {
    const hidden = await this.hidden()

    if (!hidden.size) return

    const [tabs, groups] = await Promise.all([
      chrome.tabs.query({ windowId }),
      chrome.tabGroups.query({ windowId }),
    ])
    const collapsed = new Set(groups.filter((group) => group.collapsed).map((group) => group.id))
    const active = tabs.find((tab) => tab.active)

    if (active?.id === undefined || !hidden.has(successorOf(tabs, collapsed) ?? -1)) return

    const next = nextTab(tabs, windowId, new Set([active.id]), hidden)

    if (typeof next === 'number' && active.openerTabId !== next) {
      await chrome.tabs.update(active.id, { openerTabId: next }).catch(() => undefined)
    }
  }
}
