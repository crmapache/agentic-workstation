import type { CSSProperties } from 'react'

import type {
  CalendarWire,
  CalendarSourceWire,
  CalendarMeetingWire,
  CalendarOverlapWire,
} from '@agentic-workstation/remote-protocol/planning-wire-types'

import { addDays, midnightOf } from '../../lib/days.utils'
import {
  DAY_MINUTES,
  WEEK_DOTS_MAX,
  MIN_BLOCK_MINUTES,
  SCROLL_BEFORE_MINUTES,
  SCROLL_BEFORE_NOW_MINUTES,
} from './calendar.constants'
import type { DayBlock, StatusTag, SyncSummary } from './calendar.types'

/** Сутки дня по часам телефона: [местная полночь, следующая полночь). */
export const dayBounds = (day: string): { from: number; to: number } => ({
  from: midnightOf(day),
  to: midnightOf(addDays(day, 1)),
})

/** Минута дня момента now. */
export const minuteOfDay = (now: number): number => {
  const at = new Date(now)

  return at.getHours() * 60 + at.getMinutes()
}

/**
 * Минута суток дня, на которой стоит момент: до него - 0, после - 1440. По часам, а не по прошедшему с
 * полуночи: в день перевода стрелок встреча в 10:00 иначе вставала бы на 9:00 (как в окне, ADR 0293).
 */
const minuteIn = (day: string, ms: number): number => {
  const { from, to } = dayBounds(day)

  if (ms <= from) return 0

  return ms >= to ? DAY_MINUTES : minuteOfDay(ms)
}

/** Рабочее время дня отрезками его минут; выходной - пусто. Пояс работы, если он свой, посчитала IDE. */
export const workOn = (
  { workDays, workHours, workSpans }: Pick<CalendarWire, 'workDays' | 'workHours' | 'workSpans'>,
  day: string,
): { from: number; to: number }[] => {
  if (!workSpans) {
    return workDays.includes(new Date(midnightOf(day)).getDay()) ? [workHours] : []
  }

  return workSpans
    .map((span) => ({ from: minuteIn(day, span.from), to: minuteIn(day, span.to) }))
    .filter((span) => span.to > span.from)
}

/** События на весь день, задевающие день: даты сравниваются строкой, пояс не важен. */
export const allDayOn = (meetings: readonly CalendarMeetingWire[], day: string) =>
  meetings.filter(({ allDay }) => allDay !== null && allDay.from <= day && day < allDay.to)

/** Встречи со временем, задевающие день. */
export const timedOn = (meetings: readonly CalendarMeetingWire[], day: string) => {
  const { from, to } = dayBounds(day)

  return meetings.filter((one) => one.allDay === null && one.start < to && one.end > from)
}

/**
 * Прошла ли встреча: со временем - кончилась (идущая ещё нет), на весь день - её последний день
 * раньше сегодняшнего. Прошедшие тише: видно, что их время позади.
 */
export const isPast = (meeting: CalendarMeetingWire, now: number, today: string): boolean =>
  meeting.allDay ? meeting.allDay.to <= today : meeting.end <= now

/** Идёт ли встреча сейчас. */
export const isLive = (meeting: CalendarMeetingWire, now: number): boolean =>
  meeting.allDay === null && meeting.start <= now && now < meeting.end

/** Метка словом: отменённая и отклонённая - тише, под вопросом - пунктиром, как в окне. */
export const statusTagOf = (meeting: CalendarMeetingWire): StatusTag => {
  if (meeting.status === 'cancelled') return 'cancelled'
  if (meeting.response === 'declined') return 'declined'
  if (meeting.status === 'tentative' || meeting.response === 'tentative') return 'tentative'

  return null
}

/**
 * Накладки, которые горят: просмотренные человеком в окне IDE - нет (правило окна). Ключ встречи -
 * мягкая ли худшая из её накладок.
 */
const clashesOf = (overlaps: readonly CalendarOverlapWire[]): Map<string, boolean> => {
  const clash = new Map<string, boolean>()

  for (const overlap of overlaps.filter((one) => !one.seen)) {
    for (const key of [overlap.a, overlap.b])
      clash.set(key, (clash.get(key) ?? true) && overlap.soft)
  }

  return clash
}

/**
 * Встречи дня колонками, как в календарях и в окне IDE: пересекающиеся по видимой высоте делят
 * ширину, каждая - в первую свободную колонку своей группы. Накладка - по накладкам IDE, а не по
 * высоте: короткая встреча встык с длинной выглядит соседом, но накладкой не считается.
 */
export const blocksOn = (
  meetings: readonly CalendarMeetingWire[],
  overlaps: readonly CalendarOverlapWire[],
  day: string,
): DayBlock[] => {
  const clash = clashesOf(overlaps)
  const fragments = timedOn(meetings, day)
    .map((meeting) => {
      const start = minuteIn(day, meeting.start)
      const startMinute = Math.min(start, DAY_MINUTES - MIN_BLOCK_MINUTES)

      return {
        meeting,
        startMinute,
        endMinute: Math.max(minuteIn(day, meeting.end), startMinute + MIN_BLOCK_MINUTES),
      }
    })
    .sort((a, b) => a.startMinute - b.startMinute || b.endMinute - a.endMinute)
  const blocks: DayBlock[] = []
  let group: DayBlock[] = []
  let groupEnd = -1
  const closeGroup = () => {
    const columns = Math.max(1, ...group.map((block) => block.column + 1))

    for (const block of group) block.columns = columns

    group = []
  }

  for (const fragment of fragments) {
    if (fragment.startMinute >= groupEnd) closeGroup()

    const taken = new Set(
      group.filter((block) => block.endMinute > fragment.startMinute).map((block) => block.column),
    )
    let column = 0

    while (taken.has(column)) column += 1

    const soft = clash.get(fragment.meeting.key)
    const block = {
      ...fragment,
      column,
      columns: 1,
      clashing: soft !== undefined,
      soft: soft === true,
    }

    group.push(block)
    blocks.push(block)
    groupEnd = Math.max(groupEnd, fragment.endMinute)
  }

  closeGroup()

  return blocks
}

/** Встречи, с которыми эта в накладке (непросмотренной или просмотренной - карточке важны обе). */
export const clashPartners = (
  meeting: CalendarMeetingWire,
  meetings: readonly CalendarMeetingWire[],
  overlaps: readonly CalendarOverlapWire[],
): { overlap: CalendarOverlapWire; other: CalendarMeetingWire }[] =>
  overlaps.flatMap((overlap) => {
    const otherKey =
      overlap.a === meeting.key ? overlap.b : overlap.b === meeting.key ? overlap.a : null
    const other = meetings.find((one) => one.key === otherKey)

    return other ? [{ overlap, other }] : []
  })

/** Цвета календарей встреч дня по порядку - точки под днём недели, не больше WEEK_DOTS_MAX. */
export const dotsOn = (
  meetings: readonly CalendarMeetingWire[],
  sources: readonly CalendarSourceWire[],
  day: string,
): number[] => {
  const colors = [...allDayOn(meetings, day), ...timedOn(meetings, day)].map(
    (meeting) => sources.find((source) => source.id === meeting.sourceIds[0])?.color ?? 0,
  )

  return [...new Set(colors)].slice(0, WEEK_DOTS_MAX)
}

/** Как читались видимые календари - для строки под заголовком. */
export const syncSummaryOf = (sources: readonly CalendarSourceWire[]): SyncSummary => {
  const read = sources.flatMap((source) => (source.lastOkAt === null ? [] : [source.lastOkAt]))

  return {
    reading: sources.some((source) => source.phase === 'queued' || source.phase === 'running'),
    failed: sources.filter((source) => source.failure !== null).length,
    oldestOk: read.length > 0 ? Math.min(...read) : null,
  }
}

/**
 * С какой минуты открыть сетку дня: сегодня - за час до «сейчас», другой день - за час до
 * начала рабочего дня или первой встречи, что раньше.
 */
export const scrollMinuteOf = (
  day: string,
  blocks: readonly DayBlock[],
  workFrom: number,
  now: number,
  today: string,
): number => {
  if (day === today) {
    return Math.max(0, minuteOfDay(now) - SCROLL_BEFORE_NOW_MINUTES)
  }

  const first = Math.min(workFrom, ...blocks.map((block) => block.startMinute))

  return Math.max(0, first - SCROLL_BEFORE_MINUTES)
}

const percent = (minutes: number): string => `${(minutes / DAY_MINUTES) * 100}%`

/** Место встречи на сетке: доля суток сверху, высота и колонка среди соседей. */
export const blockStyle = (block: DayBlock): CSSProperties =>
  ({
    '--top': percent(block.startMinute),
    '--height': percent(block.endMinute - block.startMinute),
    '--column': block.column,
    '--columns': block.columns,
  }) as CSSProperties

/** Место отрезка суток (рабочее время) или линии (сейчас): верх и высота долями суток. */
export const spanStyle = (from: number, to: number = from): CSSProperties =>
  ({ '--top': percent(from), '--height': percent(to - from) }) as CSSProperties
