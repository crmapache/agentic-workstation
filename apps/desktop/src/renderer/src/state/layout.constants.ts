import type { ProviderId } from '@shared/providers'
import { PROVIDER_IDS } from '@shared/providers'

import type { PanelSide, ProjectViews, ProviderViewId } from './layout.types'

/**
 * Виды, которые есть сейчас, - в порядке иконок своей полосы. Сохранённый вид не из списка -
 * удалённый, его не открыть. Тип вида выводится из списка (layout.types.ts), а описание вида -
 * исчерпывающая таблица по видам в workbench/views: вид без описания не соберётся.
 */
export const SIDE_VIEW_IDS = ['files', 'changes', 'favorites'] as const
export const MAIN_VIEW_IDS = [
  'file',
  'tracker',
  'artifacts',
  'scenarios',
  'calendar',
  'statistics',
  'tasks',
  'connectors',
  'harness',
  'inbox',
  'vault',
] as const

/** Панель провайдера в полосе зоны 3: зов, звук и переход к разговору - в панель своего провайдера. */
export const PROVIDER_VIEW_OF = {
  claude: 'claude-code',
  codex: 'codex',
  antigravity: 'antigravity',
  kimi: 'kimi',
  opencode: 'open-models',
} as const satisfies Record<ProviderId, string>

/** Панели провайдеров - у каждого провайдера своя, в порядке провайдеров (полоса зоны 3). */
export const PROVIDER_VIEW_IDS: readonly ProviderViewId[] = PROVIDER_IDS.map(
  (id) => PROVIDER_VIEW_OF[id],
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
