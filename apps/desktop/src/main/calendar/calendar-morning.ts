import { randomUUID } from 'node:crypto'

import type { CalendarSource, CalendarFailure, CalendarSourceView } from '@shared/calendar'
import { isAiSourceKind } from '@shared/calendar'
import type { CalendarSettings } from '@shared/calendar-settings'
import { isWorkDay } from '@shared/calendar-settings'
import type { InboxItem } from '@shared/inbox'

import { action, blankItem } from '../inbox/inbox-items'
import { localMidnight } from './calendar-window'
import { isScreenWorthy } from './ai/calendar-ai-grant'

/** Дата дня на часах этого компьютера: «2026-11-24». */
export const localDay = (now: number): string => {
  const date = new Date(now)
  const pad = (value: number) => String(value).padStart(2, '0')

  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** Идёт ли рабочее время: рабочий день и час внутри рабочих часов. */
export const isWorkTime = (settings: CalendarSettings, now: number): boolean => {
  const date = new Date(now)
  const minute = date.getHours() * 60 + date.getMinutes()
  const { from, to } = settings.workHours

  return isWorkDay(settings, localMidnight(now)) && minute >= from && minute < to
}

/**
 * Пора ли утреннему синку: рабочий день, рабочее время идёт, а сегодня его ещё не было.
 * IDE открыли к обеду - синк тогда же; после конца рабочего дня - уже завтра. Ответ - дата
 * дня, которую запомнить, или null.
 */
export const morningDue = (
  settings: CalendarSettings,
  morningOn: string,
  now: number,
): string | null => {
  const today = localDay(now)

  if (settings.morningSync === 'off' || morningOn === today) return null

  return isWorkTime(settings, now) ? today : null
}

/**
 * Что сделать утром с ИИ-источниками, которые сегодня ещё не читались: прочитать (если человек
 * так выбрал) или напомнить. Экран при чтении ждёт, пока человек отойдёт (ADR 0177): мышь у
 * человека за работой не забирают.
 */
export const morningPlan = (
  settings: CalendarSettings,
  sources: readonly CalendarSource[],
  lastOkAt: (id: string) => number | null,
  now: number,
): { read: CalendarSource[]; remind: CalendarSource[] } => {
  const today = localMidnight(now)
  const stale = sources.filter(
    (source) => isAiSourceKind(source.kind) && (lastOkAt(source.id) ?? 0) < today,
  )
  const reads = settings.morningSync === 'sync'

  return { read: reads ? stale : [], remind: reads ? [] : stale }
}

/** Карточка «календари сегодня не читались»: кнопка Sync читает все, вторая открывает календарь. */
export const staleCard = (sources: readonly CalendarSource[]): InboxItem =>
  blankItem({
    kind: 'reminder',
    tone: 'attention',
    title: sources.length === 1 ? 'Calendar not synced today' : 'Calendars not synced today',
    body: [
      ...sources.map((source) => `- ${source.name}`),
      '',
      'AI reads them when you press Sync.',
    ].join('\n'),
    source: 'Calendar',
    actions: [action('syncCalendar', { primary: true }), action('showCalendar')],
  })

/**
 * Начало id карточки «экран ждёт»: за ним день. По нему часы находят свою карточку и после
 * перезапуска IDE - сама карточка живёт в уведомлениях, а память часов - нет.
 */
export const AWAY_CARD = 'calendar-away:'

/**
 * Что осталось экрану сегодня: не прочитан сегодня, и это экранный источник или источник в
 * браузере с запасным путём, чей браузер сегодня уже сказал «не вышло». После перезапуска IDE
 * часы снова ждут для них человека, а не забывают их до завтра.
 */
export const leftForScreen = (source: CalendarSourceView, now: number): boolean => {
  const today = localMidnight(now)
  const { sync } = source

  if ((sync.lastOkAt ?? 0) >= today || !isAiSourceKind(source.kind)) return false
  if (source.kind === 'ai-screen') return true

  return (
    source.kind === 'ai-browser' &&
    source.screen !== null &&
    (sync.lastTriedAt ?? 0) >= today &&
    sync.failure !== null &&
    isScreenWorthy(sync.failure)
  )
}

/**
 * Экран ждёт человека (ADR 0177): ИИ прочитает его сам, когда человек отойдёт от компьютера, или
 * сразу по кнопке Sync.
 */
export const awayCard = (sources: readonly CalendarSource[], now: number): InboxItem =>
  blankItem({
    id: `${AWAY_CARD}${localDay(now)}:${randomUUID().slice(0, 8)}`,
    kind: 'reminder',
    tone: 'info',
    title:
      sources.length === 1
        ? 'Calendar waits for a free screen'
        : 'Calendars wait for a free screen',
    body: [
      ...sources.map((source) => `- ${source.name}`),
      '',
      'AI reads them on the screen once you leave the computer for a few minutes, or now when you press Sync.',
    ].join('\n'),
    source: 'Calendar',
    actions: [action('syncCalendar', { primary: true }), action('showCalendar')],
  })

/** Почему синк без человека не прочитал источник - словами карточки; редкое - общими. */
const FAILURE_WORDS: Partial<Record<CalendarFailure, string>> = {
  'login-required': 'sign in to the calendar in that Chrome profile',
  'sign-in-failed': 'AI could not sign in with the Vault entry',
  'sign-in-entry-missing': 'its Vault sign-in entry is gone',
  'profile-offline': 'the Chrome profile is not open',
  'provider-missing': 'the AI is not installed or did not answer',
  'computer-denied': 'Computer Use needs permissions',
  timeout: 'it took too long',
  'connector-off': 'its connector is turned off',
}

/** Синк без человека (утро, свободный экран) не прочитал источник: человек узнаёт сразу. */
export const unattendedFailureCard = (
  source: CalendarSource,
  failure: CalendarFailure,
): InboxItem =>
  blankItem({
    kind: 'message',
    tone: 'attention',
    title: `${source.name} did not sync`,
    body: `The sync could not read it: ${FAILURE_WORDS[failure] ?? 'AI could not read the calendar'}.`,
    source: 'Calendar',
    actions: [action('showCalendar', { primary: true })],
  })
