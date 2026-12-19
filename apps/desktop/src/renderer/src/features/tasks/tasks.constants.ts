import type { TaskWindow, TaskRunState, TaskCheckOutcome } from '@shared/tasks'

import type { BadgeTone } from '@agentic-workstation/ui/Badge.types'
import type { NoteLineTone } from '@agentic-workstation/ui/NoteLine.types'

import type { TasksTab } from './tasks.types'

export const TASK_TABS: readonly TasksTab[] = ['tasks', 'runs']

/** Тон метки прогона: ждёт тебя - внимание, сбой - красный, готово - зелёный. */
export const STATE_TONES: Record<TaskRunState, BadgeTone> = {
  running: 'info',
  waiting: 'accent',
  sleeping: 'neutral',
  done: 'success',
  failed: 'danger',
  stopped: 'neutral',
  skipped: 'neutral',
}

/** Как часто стареют «Next Today 09:00» и «Last run Yesterday». */
export const CLOCK_TICK_MS = 60_000

/** Часы письма ИИ на плашке тикают по секундам: «0:42», а не «0:00» на всю минуту. */
export const CLOCK_SECOND_MS = 1_000

/** Дни недели формы - с понедельника, по ISO. */
export const WEEKDAYS: readonly number[] = [1, 2, 3, 4, 5, 6, 7]

/** Дни месяца для «раз в месяц»: 31 - «последний день». */
export const MONTH_DAYS: readonly number[] = Array.from({ length: 31 }, (_, index) => index + 1)

/** Первое окно interval по «Add hours»: рабочий день. */
export const FIRST_WINDOW: TaskWindow = { from: 9 * 60, to: 18 * 60 }

/** Следующее окно встаёт через столько минут после конца прошлого и идёт столько. */
export const WINDOW_GAP = 60
export const WINDOW_LENGTH = 2 * 60

/** Последняя минута суток: новое окно не уходит за полночь само - это решает человек. */
export const DAY_END = 24 * 60 - 1

/** Таймауты проверки перед запуском в форме (ADR 0241), секунды: от быстрой до потолка. */
export const CHECK_TIMEOUTS: readonly number[] = [15, 30, 60, 120, 300]

/** Потолки трат в день в форме (ADR 0244), доллары; 0 - без потолка. */
export const DAILY_BUDGETS: readonly number[] = [0, 0.5, 1, 2, 5, 10, 20]

/** Тон строки последней проверки: нового нет - спокойно, работа - заметно, сбой - красным. */
export const CHECK_TONES: Record<TaskCheckOutcome, NoteLineTone> = {
  quiet: 'neutral',
  work: 'accent',
  failed: 'danger',
}
