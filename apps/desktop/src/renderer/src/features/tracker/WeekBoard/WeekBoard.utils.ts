import type { TrackerCard, TrackerList, TrackerGroup } from '@shared/tracker'
import {
  dayTitle,
  mondayOf,
  shiftDate,
  weekDates,
  dayGroupId,
  weeksBetween,
} from '@shared/tracker-days'

import { ROW, DAY_LIMIT, DAY_WIDTH, STRIP_WIDTH, WEEKS_AHEAD } from './WeekBoard.constants'
import type { PastWeek, WeekLayout, WeekLayoutArgs } from './WeekBoard.types'

/** День листа, где карточек нет: доска присылает только дни, в которых что-то стоит. */
export const emptyDay = (listId: string, date: string | null): TrackerGroup => ({
  id: dayGroupId(listId, date),
  title: dayTitle(date),
  subtitle: '',
  isDay: true,
  day: date,
  done: false,
  tasks: [],
})

/** Семь дней недели с карточками и пустые. */
export const weekDaysOf = (list: TrackerList, monday: string): TrackerGroup[] => {
  const days = new Map(list.groups.map((group) => [group.day, group]))

  return weekDates(monday).map((date) => days.get(date) ?? emptyDay(list.id, date))
}

/** Понедельники недель, в которых что-то стоит. */
const busyMondays = (list: TrackerList): string[] => [
  ...new Set(list.groups.flatMap(({ day }) => (day === null ? [] : [mondayOf(day)]))),
]

/**
 * Недели от текущей вниз: ближайшие подряд, даже пустые, а дальше - только где что-то есть: карточка
 * на май не должна тянуть за собой двадцать пустых недель. more - сколько добавили кнопкой.
 */
export const comingWeeks = (list: TrackerList, today: string, more: number): string[] => {
  const current = mondayOf(today)
  const near = Array.from({ length: WEEKS_AHEAD + 1 + more }, (_, index) =>
    shiftDate(current, 7 * index),
  )
  const far = busyMondays(list).filter((monday) => monday > (near.at(-1) ?? current))

  return [...near, ...far.sort()]
}

/** Прошлые недели, где что-то было, - последняя первой. */
export const pastWeeksOf = (list: TrackerList, today: string): PastWeek[] => {
  const current = mondayOf(today)

  return busyMondays(list)
    .filter((monday) => weeksBetween(monday, current) > 0)
    .sort()
    .reverse()
    .map((monday) => {
      const days = weekDaysOf(list, monday)
      const tasks = days.flatMap((day) => day.tasks)

      return {
        monday,
        counts: days.map((day) => day.tasks.length),
        total: tasks.length,
        left: tasks.filter((card) => !card.done).length,
      }
    })
}

/** Несделанное из прошлых недель. Карточка, чей срок держит сценарий (ADR 0110), не переносится. */
export const leftFromPast = (list: TrackerList, today: string): TrackerCard[] => {
  const current = mondayOf(today)

  return list.groups
    .filter((group) => group.day !== null && group.day < current)
    .flatMap((group) => group.tasks.filter((card) => !card.done && card.lock === null))
}

/**
 * Карточки дня, видные сразу: открытые - все, сделанные - пока всего не больше потолка. Прятать
 * открытую нельзя: её не сделают, потому что не увидят.
 */
export const dayCards = (tasks: readonly TrackerCard[], showAll: boolean): TrackerCard[] => {
  if (showAll || tasks.length <= DAY_LIMIT) return [...tasks]

  let room = Math.max(0, DAY_LIMIT - tasks.filter((card) => !card.done).length)

  return tasks.filter((card) => {
    if (!card.done) return true

    room -= 1

    return room >= 0
  })
}

/**
 * Тихий день - тот, что может уступить место: пустой или, на этой неделе, прошедший со всем
 * сделанным. Сегодня не тихое никогда, а в прошлой неделе, которую раскрыли посмотреть, тихие
 * только пустые дни.
 */
const isQuiet = (day: TrackerGroup, today: string): boolean => {
  const date = day.day ?? ''

  if (date === today) return false
  if (day.tasks.length === 0) return true

  return date < today && date >= mondayOf(today) && day.tasks.every((card) => card.done)
}

/** Кому первому достаётся свободное место: ближайшим дням впереди, потом прошедшим с конца. */
const byNearness =
  (today: string) =>
  (a: TrackerGroup, b: TrackerGroup): number => {
    const [left, right] = [a.day ?? '', b.day ?? '']
    const isPast = Number(left < today) - Number(right < today)

    if (isPast !== 0) return isPast

    return left < today ? (left < right ? 1 : -1) : left < right ? -1 : 1
  }

/**
 * Раскладка недели во всю ширину (ADR 0289, вариант B прототипа): неделя видна целиком всегда. Места
 * хватает на семь читаемых колонок - раскрыты все дни; тесно - тихие дни сжимаются в полоски, а
 * оставшееся место занимают ближайшие из них. Дни с работой раскрыты всегда, пусть и мелкими
 * карточками. Что человек свернул или развернул сам - как он сказал.
 */
export const layoutWeek = ({ days, today, width, scale, folded }: WeekLayoutArgs): WeekLayout => {
  const strip = STRIP_WIDTH.control * scale + STRIP_WIDTH.gap
  const room = width - 2 * ROW.padding - (days.length - 1) * ROW.gap
  const columnOf = (open: number) => (room - (days.length - open) * strip) / open
  const quiet = days.filter((day) => isQuiet(day, today)).sort(byNearness(today))
  const busy = days.length - quiet.length
  const spare = new Set<string>()

  // Вся неделя пустая и тесно - ни один день места не просит: полоски поделят её поровну.
  if (busy > 0 || columnOf(days.length) >= DAY_WIDTH.roomy * scale) {
    for (const day of quiet) {
      if (columnOf(busy + spare.size + 1) >= DAY_WIDTH.roomy * scale) spare.add(day.id)
    }
  }

  const laid = days.map((group) => {
    const own = folded[group.id]
    const isOpen = own === undefined ? !quiet.includes(group) || spare.has(group.id) : !own

    return { group, isOpen }
  })
  const open = laid.filter((day) => day.isOpen).length
  const column = open === 0 ? 0 : columnOf(open)

  return { days: laid, column, isCompact: column < DAY_WIDTH.compactBelow * scale }
}
