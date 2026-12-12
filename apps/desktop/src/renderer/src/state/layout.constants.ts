import type { ProviderId } from '@shared/providers'
import { PROVIDER_IDS } from '@shared/providers'

import type {
  PanelSide,
  MainViewId,
  SideViewId,
  ProjectViews,
  ProviderViewId,
} from './layout.types'

/** Виды, которые есть сейчас. Сохранённый вид не из списка - удалённый, его не открыть. */
export const SIDE_VIEW_IDS: readonly SideViewId[] = ['files', 'changes']
export const MAIN_VIEW_IDS: readonly MainViewId[] = [
  'file',
  'tracker',
  'scenarios',
  'tasks',
  'calendar',
  'statistics',
  'connectors',
  'inbox',
  'vault',
  'extensions',
  'harness',
]
export const PROVIDER_VIEW_IDS: readonly ProviderViewId[] = [
  'claude-code',
  'codex',
  'antigravity',
  'kimi',
  'open-models',
]

/** Панель провайдера в полосе зоны 3: зов, звук и переход к разговору - в панель своего провайдера. */
export const PROVIDER_VIEW_OF: Readonly<Record<ProviderId, ProviderViewId>> = {
  claude: 'claude-code',
  codex: 'codex',
  antigravity: 'antigravity',
  kimi: 'kimi',
  opencode: 'open-models',
}

/** Провайдеры, чья панель уже есть в окне (её вид - в PROVIDER_VIEW_IDS), по порядку полосы. */
export const PANEL_PROVIDERS: readonly ProviderId[] = PROVIDER_IDS.filter((id) =>
  PROVIDER_VIEW_IDS.includes(PROVIDER_VIEW_OF[id]),
)

/**
 * Зазор между листами окна - --space-2 (Workbench.module.scss). Место середины и левой
 * панели считается вместе с ним: свёрнутые, они отдают соседям и свой зазор.
 */
export const SHEET_GAP = 8

/**
 * Уже панель не бывает. У разговора 250 - просьба владельца: окно ставят узкой колонкой
 * ради него, и уже 250 он не сжимается никогда - минимальное окно главного процесса
 * (MIN_WINDOW_SIZE) ровно под него и полосы иконок, а левая панель, которой рядом нет
 * места, прячется (isSideShown). Потолка нет: шире панель растёт только в место середины,
 * а та, когда места мало, сворачивается сама - панель дотягивается до самой полосы иконок.
 */
export const PANEL_MIN_WIDTH: Record<PanelSide, number> = { side: 180, provider: 250 }

/**
 * Меньше этого месту середины не быть: уже 300 у листа в нём ни код, ни сценарии не
 * читаются, и середина сворачивается сама, пока место не вернётся, а её место забирает
 * правая колонка. Место считается вместе с зазором до правой панели. Окно, где всего
 * места меньше, держит середину во всё место - когда панели уступили его целиком
 * (makeRoomForMain).
 */
export const MAIN_MIN_WIDTH = 300 + SHEET_GAP

export const DEFAULT_PANEL_WIDTH: Record<PanelSide, number> = {
  side: 280,
  // Разговор с Claude Code - это лента с кодом и диффами: уже 520 ей тесно.
  provider: 520,
}

/**
 * Ниже терминал не бывает (просьба владельца), и панель провайдера над ним - тоже, пока
 * колонке хватает места на обоих. Не хватает - делят её пополам (ADR 0037).
 */
export const TERMINAL_MIN_HEIGHT = 250
export const PROVIDER_MIN_HEIGHT = 250

/** Открытый терминал - половина колонки, как попросил владелец. */
export const DEFAULT_TERMINAL_SHARE = 0.5

/**
 * Виды проекта, в котором человек ещё не был: дерево, файл и разговор с Claude Code, терминал
 * спрятан. С ними же открывается и самая первая раскладка.
 */
export const DEFAULT_PROJECT_VIEWS: ProjectViews = {
  side: { activeViewId: 'files', isOpen: true },
  main: { activeViewId: 'file', isOpen: true },
  provider: { activeViewId: 'claude-code', isOpen: true },
  terminal: { isOpen: false },
}

/** Ключ в localStorage. Версия в имени: сменилась форма - старое не подхватится. */
export const LAYOUT_STORAGE_KEY = 'agentic-workstation.layout.v1'
