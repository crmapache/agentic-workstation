import type { RefObject } from 'react'
import { useRef, useState, useLayoutEffect } from 'react'

import type { TrackerList, TrackerGroup } from '@shared/tracker'
import { mondayOf, dayGroupId, dayGroupOf } from '@shared/tracker-days'

import { useTrackerActions } from '../tracker.actions'
import type { TrackerReveal } from '../tracker.types'
import { revealedGroup } from '../tracker.utils'
import { useBoard } from '../Board/Board.context'
import { isoDay } from '../../../lib/dates.utils'
import { WEEKS_MORE, AWAY_EDGE_PX } from './WeekBoard.constants'
import { emptyDay, weekDaysOf, comingWeeks, pastWeeksOf, leftFromPast } from './WeekBoard.utils'

/**
 * Ширина страницы недель: от неё зависит, каким дням хватает места. Меряется до отрисовки. Спрятанный вид
 * ширины не имеет, и ноль - не мера: по нему недели сжались бы, а прокрутка съехала бы.
 */
export const usePageWidth = (page: RefObject<HTMLElement | null>): number => {
  const [width, setWidth] = useState(0)

  useLayoutEffect(() => {
    const node = page.current

    if (!node) return

    const measure = () => {
      if (node.clientWidth > 0) setWidth(node.clientWidth)
    }
    const observer = new ResizeObserver(measure)

    measure()
    observer.observe(node)

    return () => observer.disconnect()
  }, [page])

  return width
}

/** Куда ушла текущая неделя: выше или ниже видимого - туда и ведёт «This week»; null - видна. */
export const useAwayWeek = (scroller: RefObject<HTMLElement | null>) => {
  const [away, setAway] = useState<'up' | 'down' | null>(null)
  const current = () => scroller.current?.querySelector('[data-this-week]')

  return {
    away,
    handleScroll: () => {
      const view = scroller.current?.getBoundingClientRect()
      const week = current()?.getBoundingClientRect()

      if (!view || !week) return

      setAway(
        week.top > view.bottom - AWAY_EDGE_PX
          ? 'down'
          : week.bottom < view.top + AWAY_EDGE_PX
            ? 'up'
            : null,
      )
    },
    toCurrent: () => current()?.scrollIntoView({ block: 'start', behavior: 'smooth' }),
  }
}

/**
 * Недельный лист (ADR 0289): текущая неделя сверху, будущие ниже, прошлые - списком по кнопке. Лист
 * открывается с закрытым прошлым: первое, что видно, - эта неделя. Карточку, которую просят
 * показать, доска достаёт сама: раскрывает список и её неделю или карточки без срока.
 */
export const useWeekBoard = (list: TrackerList) => {
  const { today: midnight, reveal } = useBoard()
  const { apply } = useTrackerActions()
  const today = isoDay(midnight)
  const [isPastOpen, setPastOpen] = useState(false)
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set())
  const [isTrayOpen, setTrayOpen] = useState(false)
  const [more, setMore] = useState(0)
  const [seen, setSeen] = useState<TrackerReveal | null>(null)
  const moving = useRef(false)
  const left = leftFromPast(list, today)

  if (reveal !== seen) {
    setSeen(reveal)

    const groupId = reveal && !reveal.still ? revealedGroup(list, reveal.id) : null
    const day = groupId === null ? undefined : dayGroupOf(groupId)?.date

    if (day === null) setTrayOpen(true)
    if (day && day < mondayOf(today)) {
      setPastOpen(true)
      setOpened(new Set([...opened, mondayOf(day)]))
    }
  }

  return {
    today,
    past: pastWeeksOf(list, today),
    weeks: comingWeeks(list, today, more),
    undated: list.groups.find((group) => group.day === null) ?? emptyDay(list.id, null),
    left,
    daysOf: (monday: string): TrackerGroup[] => weekDaysOf(list, monday),
    isPastOpen,
    togglePast: () => setPastOpen(!isPastOpen),
    opened,
    toggleWeek: (monday: string) =>
      setOpened(
        new Set(
          opened.has(monday) ? [...opened].filter((one) => one !== monday) : [...opened, monday],
        ),
      ),
    isTrayOpen,
    toggleTray: () => setTrayOpen(!isTrayOpen),
    showMoreWeeks: () => setMore(more + WEEKS_MORE),
    /** Несделанное из прошлых недель - на сегодня, по порядку; второе нажатие посреди - не в счёт. */
    moveLeft: async () => {
      if (moving.current) return

      moving.current = true

      try {
        for (const card of left) {
          const { ok } = await apply({
            kind: 'card.move',
            id: card.id,
            groupId: dayGroupId(list.id, today),
            beforeId: null,
          })

          if (!ok) return
        }
      } finally {
        moving.current = false
      }
    },
  }
}
