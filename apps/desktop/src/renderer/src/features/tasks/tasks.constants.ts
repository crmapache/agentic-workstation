import type { TaskWindow, TaskRunState } from '@shared/tasks'

import type { BadgeTone } from '@agentic-workstation/ui/Badge.types'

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
