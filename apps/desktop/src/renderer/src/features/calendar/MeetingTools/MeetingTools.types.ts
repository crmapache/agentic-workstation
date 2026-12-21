import type { CalendarSourceView } from '@shared/calendar'
import type { CalendarMeeting } from '@shared/calendar-overlaps'

export type MeetingToolsProps = {
  meeting: CalendarMeeting
  sources: readonly CalendarSourceView[]
  /** Накладывается на другую встречу: чат узнаёт, что есть что разводить. */
  clashing: boolean
  /** Встреча ушла в чат: карточка своё сделала. */
  onHanded: () => void
}
