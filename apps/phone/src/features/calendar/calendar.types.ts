import type { CalendarMeetingWire } from '@agentic-workstation/remote-protocol/planning-wire-types'

/**
 * Встреча на одном дне сетки: минуты от полуночи этого дня (обрезаны его краями) и колонка среди
 * встреч, которые с ней пересекаются.
 */
export type DayBlock = {
  meeting: CalendarMeetingWire
  startMinute: number
  endMinute: number
  column: number
  columns: number
  /** Встреча в накладке, которую человек ещё не видел: обводка предупреждения. */
  clashing: boolean
  /** Накладка мягкая: одна из встреч под вопросом. */
  soft: boolean
}

/** Метка встречи словом: под вопросом, отклонена, отменена; null - обычная. */
export type StatusTag = 'tentative' | 'declined' | 'cancelled' | null

/**
 * Как читались календари: идёт ли чтение, сколько не прочиталось, когда прочитан самый давний
 * (null - ни один ещё не читался).
 */
export type SyncSummary = { reading: boolean; failed: number; oldestOk: number | null }
