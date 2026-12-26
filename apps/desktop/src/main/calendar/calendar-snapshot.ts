import type { SourceSync, CalendarEvent, CalendarFailure } from '@shared/calendar'
import { wallClockAt, wallTimeToUtc } from '@shared/zone-time'

import type { SyncWindow } from './calendar-window'
import { touches } from './calendar-window'

/** Прочитанное источником: события и окно, которое он подтвердил прочитанным целиком. */
export type SourceResult =
  | {
      ok: true
      events: CalendarEvent[]
      covered: SyncWindow
      /** Читал ИИ: пусто там, где раньше были события, - подозрительно. */
      byAi: boolean
      /** Пояс, в котором ИИ прочитал часы календаря. */
      zone?: string
    }
  | { ok: false; failure: CalendarFailure }

/** С какого числа прежних событий пустой ответ ИИ уже подозрителен, а не просто тихая неделя. */
const SUSPICIOUS_EMPTY_FROM = 3

const inWindow = (window: SyncWindow) => (event: CalendarEvent) =>
  touches(window, event.start, event.end)

/**
 * Новый снимок источника: прежние события внутри прочитанного окна заменяются прочитанными,
 * вне окна - остаются (ИИ читает две недели, прошлое не теряется). Всё вне kept выбрасывается.
 */
export const replaceCovered = (
  previous: readonly CalendarEvent[],
  incoming: readonly CalendarEvent[],
  covered: SyncWindow,
  kept: SyncWindow,
): CalendarEvent[] =>
  [...previous.filter((event) => !inWindow(covered)(event)), ...incoming.filter(inWindow(covered))]
    .filter(inWindow(kept))
    .sort((a, b) => a.start - b.start)

/** Событие с теми же часами на стене, но в другом поясе: «10:00» остаётся «10:00». */
export const sameClockIn = (event: CalendarEvent, from: string, to: string): CalendarEvent => {
  if (event.allDay) return event

  const move = (ms: number) => {
    const { day, minutes } = wallClockAt(ms, from)
    const pad = (value: number) => String(value).padStart(2, '0')

    return wallTimeToUtc(`${day}T${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`, to) ?? ms
  }

  return { ...event, start: move(event.start), end: move(event.end) }
}

/** ИИ вернул пусто, а раньше в этом окне событий было несколько: принять, но пометить. */
export const isSuspiciousEmpty = (
  previous: readonly CalendarEvent[],
  incoming: readonly CalendarEvent[],
  covered: SyncWindow,
): boolean =>
  !incoming.some(inWindow(covered)) &&
  previous.filter(inWindow(covered)).length >= SUSPICIOUS_EMPTY_FROM

/** Синк источника после чтения: удача сбрасывает причину, неудача оставляет прежний снимок. */
export const syncAfter = (
  previous: SourceSync,
  result: SourceResult,
  snapshot: readonly CalendarEvent[],
  warned: boolean,
  now: number,
): SourceSync =>
  result.ok
    ? {
        phase: 'idle',
        lastOkAt: now,
        lastTriedAt: now,
        covered: result.covered,
        failure: null,
        warning: warned ? 'suspicious-empty' : null,
        count: snapshot.length,
        zone: result.zone ?? null,
      }
    : { ...previous, phase: 'idle', lastTriedAt: now, failure: result.failure }
