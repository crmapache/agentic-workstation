import type { CalendarEvent, CalendarState } from '@shared/calendar'
import { IDLE_SYNC } from '@shared/calendar'
import type { CalendarMeeting } from '@shared/calendar-overlaps'
import { meetingsOf, overlapsOf } from '@shared/calendar-overlaps'
import { DEFAULT_CALENDAR_SETTINGS } from '@shared/calendar-settings'
import type { TrackerCard, TrackerBoard } from '@shared/tracker'
import type { TrackerFile, TrackerComment } from '@shared/tracker-comments'

import type { PlanningSources } from '../bridge/bridge-ports'
import type { TrackerPlace } from '../../tracker/tracker-spaces'

/**
 * Календарь и трекер для тестов чтения с телефона (ADR 0232): два источника (один скрыт),
 * встречи с накладкой и доска с карточками. Подделка пишет каждый вызов, как остальные порты.
 */

export const HOUR = 60 * 60 * 1000

/** Пятница, 18 декабря 2026, полночь UTC: периоды тестов - от неё. */
export const FRIDAY = Date.UTC(2026, 11, 18)

export const eventOf = (over: Partial<CalendarEvent> & { key: string }): CalendarEvent => ({
  sourceId: 'work',
  uid: over.key,
  title: over.key,
  start: FRIDAY + 9 * HOUR,
  end: FRIDAY + 10 * HOUR,
  allDay: null,
  status: 'confirmed',
  busy: 'busy',
  response: 'accepted',
  joinUrl: null,
  location: null,
  locationUrl: null,
  format: 'call',
  organizer: { name: 'Devika', email: 'devika@x.io', url: 'https://teams.example/chat' },
  attendees: [],
  link: null,
  links: [],
  ...over,
})

export const calendarStateOf = (): CalendarState => ({
  sources: [
    {
      id: 'work',
      name: 'Work',
      color: 2,
      visible: true,
      inOverlaps: true,
      kind: 'ai-browser',
      connectorId: 'browser-1',
      profile: 'Max',
      url: 'https://outlook.example/secret-page',
      instructions: 'Open the week view',
      allowClicks: true,
      signIn: null,
      screen: null,
      weeksAhead: 2,
      ai: [],
      sync: { ...IDLE_SYNC, lastOkAt: FRIDAY, count: 3 },
    },
    {
      id: 'hidden',
      name: 'Holidays',
      color: 4,
      visible: false,
      inOverlaps: false,
      kind: 'ics',
      urlMask: 'https://ics.example',
      sync: IDLE_SYNC,
    },
  ],
  settings: DEFAULT_CALENDAR_SETTINGS,
  revision: 1,
  upcomingOverlaps: 1,
  nextOverlaps: [],
  seenOverlaps: [],
  vault: true,
})

export const cardOf = (over: Partial<TrackerCard> & { id: string }): TrackerCard => ({
  title: over.id,
  subtitle: '',
  description: '',
  due: null,
  repeat: null,
  priority: 4,
  doing: false,
  done: false,
  scenario: null,
  blockedBy: [],
  autoRun: false,
  number: null,
  doneAt: null,
  run: null,
  autoRunFailure: null,
  autoRunSent: false,
  lock: null,
  blockers: [],
  blocked: false,
  unblocks: [],
  comments: 0,
  checks: { open: 0, next: null },
  ...over,
})

export const boardOf = (projectPath: string, cards: TrackerCard[], day: string | null = null) =>
  ({
    projectPath,
    archived: [],
    projects: [
      {
        id: 'tp-1',
        title: 'Main',
        description: '',
        flows: [
          {
            id: 'flow-1',
            title: 'This week',
            subtitle: '',
            groups: [{ id: 'g-1', title: 'Friday', subtitle: '', day, tasks: cards }],
          },
        ],
      },
    ],
  }) satisfies TrackerBoard

export const fileOf = (over: Partial<TrackerFile> & { id: string }): TrackerFile => ({
  name: `${over.id}.png`,
  size: 2048,
  type: 'image/png',
  state: 'local',
  uploading: false,
  problem: null,
  ...over,
})

export const commentOf = (
  over: Partial<TrackerComment> & { id: string; cardId: string },
): TrackerComment => ({
  text: over.id,
  author: { kind: 'person' },
  createdAt: FRIDAY,
  editedAt: null,
  files: [],
  status: null,
  due: null,
  resolution: null,
  ...over,
})

export type FakePlanning = {
  sources: PlanningSources
  calls: string[]
  events: CalendarEvent[]
  state: CalendarState
  /** Доски по пути проекта; нет пути - доски у проекта нет. */
  boards: Map<string, TrackerBoard>
  /** Лог по id карточки (ADR 0236). */
  comments: Map<string, TrackerComment[]>
  /** Миниатюры по id файла - байты на этом компьютере; нет - файла здесь нет. */
  thumbnails: Map<string, string>
  revisions: { calendar: number; tracker: number }
}

export const fakePlanning = (): FakePlanning => {
  const calls: string[] = []
  const events: CalendarEvent[] = []
  const state = calendarStateOf()
  const boards = new Map<string, TrackerBoard>()
  const comments = new Map<string, TrackerComment[]>()
  const thumbnails = new Map<string, string>()
  const revisions = { calendar: 1, tracker: 1 }
  const meetingsIn = (from: number, to: number) => {
    const meetings: CalendarMeeting[] = meetingsOf(
      events.filter((event) => event.end > from && event.start < to),
      ['work'],
    )

    return { meetings, overlaps: overlapsOf(meetings, () => true) }
  }

  return {
    calls,
    events,
    state,
    boards,
    comments,
    thumbnails,
    revisions,
    sources: {
      calendar: {
        state: () => state,
        meetingsIn,
        clockFormat: () => '24h',
        viewed: () => {
          calls.push('viewed')
        },
        sync: () => {
          calls.push('sync')
        },
        revision: () => revisions.calendar,
      },
      tracker: {
        boardIfAny: (place: TrackerPlace) => {
          calls.push(`board ${place.rootPath}`)

          return Promise.resolve(boards.get(place.rootPath) ?? null)
        },
        comments: (_place: TrackerPlace, cardId: string) =>
          Promise.resolve(comments.get(cardId) ?? []),
        thumbnail: (_place: TrackerPlace, fileId: string) => {
          calls.push(`thumbnail ${fileId}`)

          return Promise.resolve(thumbnails.get(fileId) ?? null)
        },
        revision: () => revisions.tracker,
      },
    },
  }
}
