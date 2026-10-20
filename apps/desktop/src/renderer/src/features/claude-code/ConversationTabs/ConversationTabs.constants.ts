import type { LucideIcon } from 'lucide-react'
import { ListOrdered, ChartNoAxesColumn } from 'lucide-react'

import type { PanelTabKind } from '@shared/claude-panel-tabs'
import type { SoundEvent } from '@shared/claude-prefs'

import type { ClosableTabCall } from '@amazing-ide/ui/ClosableTab.types'

/** Сколько цветов групп в дизайн-системе: --color-tab-group-0 ... 5. */
export const GROUP_TONE_COUNT = 6

/**
 * Повод звука - в цвет света вкладки. Три цвета, а не семь: взгляд на полосу вмещает
 * три. Лимит - внимание, а не ошибка: это пауза.
 */
export const CALL_TONES: Record<SoundEvent, ClosableTabCall> = {
  turnDone: 'success',
  permission: 'attention',
  question: 'attention',
  plan: 'attention',
  limit: 'attention',
  extraUsage: 'attention',
  error: 'danger',
}

/** Дальше этого сдвига нажатие уже не клик, а перетаскивание. */
export const DRAG_THRESHOLD_PX = 4

/**
 * Запас, с которым проверяется смена места и ряда: рука на границе дрожит, и без него
 * соседи дрожали бы вместе с ней.
 */
export const SWAP_GAP_PX = 8

/** Сколько длится приземление брошенной вкладки - как переход сдвига соседей. */
export const LANDING_MS = 160

/** Сколько светящиеся вкладки двигаются без человека рядом (без мыши и клавиш в окне). */
export const CALLS_REST_AFTER_MS = 30_000

/** Знак форка перед именем вкладки - как в ACC; глубину показывает и отступ. */
export const FORK_MARK = '⑂'

/**
 * Вкладка панели в полосе: значок вместо точки состояния, имя и подпись крестика. Вкладка
 * прогона подписана именем сценария и несёт точку его состояния (scenarios-tab.hooks.ts).
 */
export const PANEL_TAB_LOOKS: Record<
  PanelTabKind,
  {
    icon: LucideIcon
    label: 'claudeCode.stats.tab' | 'claudeCode.scenarios.tab' | 'claudeCode.scenarios.runTab'
    close:
      | 'claudeCode.stats.closeTab'
      | 'claudeCode.scenarios.closeTab'
      | 'claudeCode.scenarios.closeRun'
  }
> = {
  statistics: {
    icon: ChartNoAxesColumn,
    label: 'claudeCode.stats.tab',
    close: 'claudeCode.stats.closeTab',
  },
  scenarios: {
    icon: ListOrdered,
    label: 'claudeCode.scenarios.tab',
    close: 'claudeCode.scenarios.closeTab',
  },
  scenarioRun: {
    icon: ListOrdered,
    label: 'claudeCode.scenarios.runTab',
    close: 'claudeCode.scenarios.closeRun',
  },
}

/** Значок вкладки панели - ростом с подпись. */
export const PANEL_TAB_ICON_SIZE = 12
