import { CALENDAR_TICK_MS } from '../calendar.constants'
import { clashPartners } from '../calendar.utils'
import { addDays, isoDayOf, mondayOf, midnightOf } from '../../../lib/days.utils'
import { useNow } from '../../../lib/now.hooks'
import type { RouteOf } from '../../../lib/route.types'
import { useCalendar } from '../../../state/planning.queries'

/**
 * Встреча по ключу из адреса - из того же ответа недели, что у сетки: открытая с сетки приходит из
 * кэша без запроса, по ссылке - тем же запросом. Нет в ответе - встречу перенесли или убрали.
 */
export const useEventScreen = (route: RouteOf<'event'>) => {
  const now = useNow(CALENDAR_TICK_MS)
  const monday = mondayOf(route.day)
  const calendar = useCalendar(route.agentId, midnightOf(monday), midnightOf(addDays(monday, 7)))
  const data = calendar.data
  const meeting = data?.meetings.find((one) => one.key === route.eventKey) ?? null

  return {
    calendar,
    data,
    meeting,
    now,
    today: isoDayOf(now),
    partners: data && meeting ? clashPartners(meeting, data.meetings, data.overlaps) : [],
  }
}
