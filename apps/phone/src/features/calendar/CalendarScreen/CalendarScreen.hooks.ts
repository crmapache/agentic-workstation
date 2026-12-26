import { useRef, useLayoutEffect } from 'react'

import type { CalendarMeetingWire } from '@agentic-workstation/remote-protocol/planning-wire-types'

import { DAY_MINUTES, CALENDAR_TICK_MS } from '../calendar.constants'
import { workOn, blocksOn, syncSummaryOf, scrollMinuteOf } from '../calendar.utils'
import { weekOf, addDays, isoDayOf, isRealDay, midnightOf } from '../../../lib/days.utils'
import { useNow } from '../../../lib/now.hooks'
import type { RouteOf } from '../../../lib/route.types'
import { useRouter } from '../../../lib/router.store'
import { useCommand } from '../../../state/commands.hooks'
import { useCalendar } from '../../../state/planning.queries'
import { useInventory } from '../../../state/remote.queries'

/**
 * Календарь машины на телефоне (ADR 0232): день из адреса (нет или кривой - сегодня), неделя вокруг
 * него одним запросом, синк кнопкой, как Sync окна. Выбор дня - заменой адреса: «назад» уводит с
 * календаря, а не листает дни. Сетка открывается на нужном часе, когда пришли встречи дня.
 */
export const useCalendarScreen = (route: RouteOf<'calendar'>) => {
  const { agentId } = route
  const now = useNow(CALENDAR_TICK_MS)
  const navigate = useRouter((state) => state.navigate)
  const inventory = useInventory(agentId).data
  const today = isoDayOf(now)
  const day = route.day && isRealDay(route.day) ? route.day : today
  const week = weekOf(day)
  const monday = week[0] ?? day
  const calendar = useCalendar(agentId, midnightOf(monday), midnightOf(addDays(monday, 7)))
  const sync = useCommand(agentId, 'calendar.sync')
  const data = calendar.data
  const blocks = data ? blocksOn(data.meetings, data.overlaps, day) : []
  const bodyRef = useRef<HTMLDivElement>(null)
  const gridRef = useRef<HTMLDivElement>(null)
  const scrolled = useRef<string | null>(null)
  // Ответ прошлой недели, пока идёт новый, - не повод прокручивать: встреч нового дня в нём нет.
  const scrollMinute =
    data && !calendar.isPlaceholderData
      ? scrollMinuteOf(day, blocks, workOn(data, day)[0]?.from ?? data.workHours.from, now, today)
      : null

  // Прокрутка - раз на день, когда пришли его встречи: дальше человек листает сам.
  useLayoutEffect(() => {
    const body = bodyRef.current
    const grid = gridRef.current

    if (!body || !grid || scrollMinute === null || scrolled.current === day) return

    scrolled.current = day
    // С полуночи - с самого верха: над часами стоят события на весь день, их не прятать.
    body.scrollTop =
      scrollMinute === 0 ? 0 : grid.offsetTop + (grid.offsetHeight * scrollMinute) / DAY_MINUTES
  }, [day, scrollMinute])

  const handlePick = (next: string) =>
    navigate({ name: 'calendar', agentId, day: next }, { replace: true })

  return {
    agentId,
    now,
    today,
    day,
    week,
    calendar,
    blocks,
    bodyRef,
    gridRef,
    machine: inventory?.machine.label,
    supported: inventory ? inventory.planning !== undefined : true,
    sync: data ? syncSummaryOf(data.sources) : null,
    syncing: sync.isPending,
    handlePick,
    handleStep: (step: -1 | 1) => handlePick(addDays(day, step * 7)),
    handleSync: () => sync.mutate({}),
    handleOpen: (meeting: CalendarMeetingWire) =>
      navigate({ name: 'event', agentId, day, eventKey: meeting.key }),
  }
}
