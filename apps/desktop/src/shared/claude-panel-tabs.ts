/**
 * Вкладки панели, которые не разговор: статистика, хаб сценариев и по вкладке на прогон. Стоят
 * в той же полосе, что и разговоры, своей группой из одной вкладки: их тащат рукой, как
 * группу, и разговоры тащат мимо них. Порядок и место хранит главный процесс.
 */

/** Виды вкладок панели. scenarioRun - вкладка одного прогона, их бывает много (key - id прогона). */
export const PANEL_TAB_KINDS = ['statistics', 'scenarios', 'scenarioRun'] as const

export type PanelTabKind = (typeof PANEL_TAB_KINDS)[number]

/** id вкладки панели: «panel:вид» или «panel:вид:ключ». С id разговоров (uuid) не пересекается. */
export type PanelTabId = `panel:${string}`

/** Вкладка панели в полосе проекта. */
export type PanelTab = {
  id: PanelTabId
  kind: PanelTabKind
  projectPath: string
  /**
   * Место в полосе проекта: сколько единиц (групп разговоров и вкладок панели) стоит левее.
   * Главный процесс уже свёл его с нынешней полосой.
   */
  at: number
  /** Чья вкладка, когда их одного вида несколько: id прогона у scenarioRun. */
  key?: string | undefined
}

/** Ключ вкладки панели: буквы, цифры, дефис - он встаёт в id и в файл состояния. */
export const PANEL_TAB_KEY = /^[A-Za-z0-9_-]{1,64}$/

export const panelTabId = (kind: PanelTabKind, key?: string): PanelTabId =>
  key ? `panel:${kind}:${key}` : `panel:${kind}`

export const isPanelTabId = (id: string | null | undefined): id is PanelTabId =>
  typeof id === 'string' && id.startsWith('panel:')
