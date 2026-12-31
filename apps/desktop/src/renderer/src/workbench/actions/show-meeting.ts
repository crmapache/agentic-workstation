import { isoDay } from '../../lib/dates.utils'
import { useLayoutStore } from '../../state/layout.store'
import type { ShowMeeting } from '../../state/show-meeting.context'
import { useCalendarStore } from '../../features/calendar/calendar.store'

/**
 * Показать встречу в календаре (ADR 0317): середина окна - календарь на её дне, карточку открывает сама
 * сетка (useRevealedMeeting). Чат остаётся на месте.
 */
export const showMeetingInCalendar: ShowMeeting = ({ key, start, allDay, isVisible }) => {
  useCalendarStore.getState().showMeeting(allDay ?? isoDay(start), isVisible ? key : null)
  useLayoutStore.getState().showMainView('calendar')
}
