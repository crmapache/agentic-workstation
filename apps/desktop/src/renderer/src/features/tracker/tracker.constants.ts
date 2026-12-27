import { Columns3, CalendarRange } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

import type { TrackerTemplate } from '@shared/tracker'

import type { RepeatPreset } from './tracker.types'

/** Значок шаблона листа: на вкладке, в выборе шаблона и в архиве. */
export const TEMPLATE_ICONS: Record<TrackerTemplate, LucideIcon> = {
  week: CalendarRange,
  board: Columns3,
}

/** Как часто доска сверяет «сегодня»: «Today» на карточках сменится на «Yesterday» в полночь. */
export const DAY_TICK_MS = 60_000

/** «Undo» уходит из угла сам через это время; отказ висит, пока не закроют. */
export const NOTICE_CLOSE_MS = 8_000

/** Итог сортировки ИИ висит дольше: в нём объяснение порядка, его читают. */
export const SORTED_CLOSE_MS = 30_000

/** Часы идущей сортировки - по секундам: строка без них неотличима от зависшей. */
export const SORT_TICK_MS = 1_000

/** Сколько карточка, к которой встала доска, ещё подсвечена после закрытия её окна. */
export const REVEAL_LIGHT_MS = 2_500

/** Сколько отмеченная на плитке подзадача ещё видна, прежде чем уступить место следующей. */
export const SUBTASK_SETTLE_MS = 700

/** Дни недели повтора: 1 - понедельник … 7 - воскресенье. */
export const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const

/** Будни - правило «Every weekday». */
export const WORK_WEEK: readonly number[] = [1, 2, 3, 4, 5]

/** Готовые правила повтора в порядке меню. */
export const REPEAT_PRESETS: readonly RepeatPreset[] = [
  'daily',
  'weekdays',
  'weekly',
  'monthly',
  'yearly',
]
