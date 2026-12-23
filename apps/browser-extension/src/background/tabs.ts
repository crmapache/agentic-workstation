import {
  AGENT_GROUP_COLOR,
  AGENT_GROUP_TITLE,
} from '@agentic-workstation/browser-protocol/protocol'
import type { TabInfo, GroupInfo } from '@agentic-workstation/browser-protocol/protocol'

import { MethodError } from './method-error'

/** Пустая вкладка агента: about:blank, а не новая вкладка Chrome - к chrome:// отладчик не подключить. */
const BLANK = 'about:blank'

/** Адрес вкладки; ещё не загруженной (только открыта, вернулась после перезапуска Chrome) - куда идёт. */
export const urlOf = (tab: chrome.tabs.Tab): string => tab.url || tab.pendingUrl || ''

export const tabInfo = (tab: chrome.tabs.Tab): TabInfo => ({
  tabId: tab.id ?? -1,
  windowId: tab.windowId,
  index: tab.index,
  title: tab.title ?? '',
  url: urlOf(tab),
  active: tab.active,
  groupId: tab.groupId,
  status: tab.status === 'loading' || tab.status === 'unloaded' ? tab.status : 'complete',
})

const groupInfo = (group: chrome.tabGroups.TabGroup): GroupInfo => ({
  groupId: group.id,
  windowId: group.windowId,
  title: group.title ?? '',
  color: group.color,
  collapsed: group.collapsed,
})

export const listTabs = async () => {
  const [tabs, groups, focused] = await Promise.all([
    chrome.tabs.query({}),
    chrome.tabGroups.query({}),
    chrome.windows.getLastFocused({ windowTypes: ['normal'] }).catch(() => null),
  ])

  return {
    tabs: tabs.filter((tab) => tab.id !== undefined).map(tabInfo),
    groups: groups.map(groupInfo),
    focusedWindowId: focused?.id ?? null,
  }
}

export const getTab = async (tabId: number): Promise<TabInfo | null> =>
  chrome.tabs.get(tabId).then(tabInfo, () => null)

/** Живая группа или null: человек мог закрыть её целиком. */
export const liveGroup = (groupId: number | null): Promise<chrome.tabGroups.TabGroup | null> =>
  groupId === null || groupId < 0
    ? Promise.resolve(null)
    : chrome.tabGroups.get(groupId).catch(() => null)

/** Номера вкладок: у вкладки без id (окно разработчика) его нет. */
export const idsOf = (tabs: readonly chrome.tabs.Tab[]): number[] =>
  tabs.flatMap((tab) => (tab.id === undefined ? [] : [tab.id]))

export const ungroupTabs = async (tabIds: readonly number[]): Promise<void> => {
  const [first, ...rest] = tabIds

  if (first !== undefined) await chrome.tabs.ungroup([first, ...rest]).catch(() => undefined)
}

/**
 * Окно, где человек был последним (обычное, не всплывающее). Окон нет вовсе - новое с пустой
 * вкладкой и без фокуса: агент не отнимает у человека клавиатуру, а его вкладка не становится
 * активной и тогда.
 */
const targetWindow = async (): Promise<number> => {
  const last = await chrome.windows.getLastFocused({ windowTypes: ['normal'] }).catch(() => null)

  if (last?.id !== undefined) return last.id

  const created = await chrome.windows.create({ focused: false })

  if (created?.id === undefined)
    throw new MethodError('no-window', 'Chrome has no window to open a tab in.')

  return created.id
}

/**
 * Положить вкладки в группу, не разворачивая её: свёрнутую человеком Chrome раскрывает, когда в
 * неё что-то добавляют.
 */
export const joinGroup = async (
  group: chrome.tabGroups.TabGroup,
  tabIds: [number, ...number[]],
): Promise<number> => {
  // Свернул ли её человек, спрашивается прямо перед добавлением: окно открытия вкладки - секунды.
  const { collapsed } = await chrome.tabGroups.get(group.id)
  const groupId = await chrome.tabs.group({ groupId: group.id, tabIds })

  if (collapsed) await chrome.tabGroups.update(groupId, { collapsed: true }).catch(() => undefined)

  return groupId
}

const createGroup = async (tabId: number, windowId: number): Promise<number> => {
  const groupId = await chrome.tabs.group({ tabIds: [tabId], createProperties: { windowId } })

  await chrome.tabGroups.update(groupId, {
    title: AGENT_GROUP_TITLE,
    color: AGENT_GROUP_COLOR,
    collapsed: false,
  })

  return groupId
}

/**
 * Новая вкладка агента: неактивная, чтобы фокус и текущая вкладка человека остались на месте, в
 * группе group и её окне. Группы нет (первая вкладка или человек её закрыл) - новая оранжевая в
 * окне, где человек был последним.
 */
export const openTab = async (
  { url, keep }: { url: string; keep: boolean },
  group: chrome.tabGroups.TabGroup | null,
): Promise<{ tab: TabInfo; groupId: number }> => {
  const windowId = group?.windowId ?? (await targetWindow())
  const tab = await chrome.tabs.create({ windowId, url: url.trim() || BLANK, active: false })
  const tabId = tab.id

  if (tabId === undefined) throw new MethodError('failed', 'Chrome did not create the tab.')

  // Вкладка проверки задания живёт неделями в фоне: Chrome в режиме экономии памяти выгрузил
  // бы её, и следующая проверка перезагрузила бы страницу (ADR 0241).
  if (keep) await chrome.tabs.update(tabId, { autoDiscardable: false }).catch(() => undefined)

  // Группу закрыли, пока вкладка открывалась, - новая вместо неё.
  const joined = group ? await joinGroup(group, [tabId]).catch(() => null) : null
  const groupId = joined ?? (await createGroup(tabId, windowId))

  return { tab: tabInfo(await chrome.tabs.get(tabId)), groupId }
}
