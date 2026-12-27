import type {
  CalendarEvent,
  CalendarState,
  CalendarOutcome,
  CalendarSourceDraft,
} from '@shared/calendar'
import { IDLE_SYNC } from '@shared/calendar'
import type { CalendarMeeting } from '@shared/calendar-overlaps'
import { meetingsOf, overlapsOf } from '@shared/calendar-overlaps'
import { DEFAULT_CALENDAR_SETTINGS } from '@shared/calendar-settings'
import type {
  TrackerOp,
  TrackerCard,
  TrackerBoard,
  TrackerOutcome,
  TrackerSendOutcome,
  TrackerSendRequest,
} from '@shared/tracker'
import type { TrackerFile, TrackerComment } from '@shared/tracker-comments'
import { dayTitle, dayGroupId } from '@shared/tracker-days'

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
      timeZone: null,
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
  subtasks: [],
  day: over.due ?? null,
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
  obstacles: [],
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

/** Доска с одним листом: без дня - канбан с колонкой Friday, с днём - недельный лист. */
export const boardOf = (
  projectPath: string,
  cards: TrackerCard[],
  day: string | null = null,
): TrackerBoard => ({
  projectPath,
  archived: [],
  lists: [
    {
      id: 'tp-1',
      title: 'Main',
      description: '',
      template: day ? 'week' : 'board',
      groups: [
        {
          id: day ? dayGroupId('tp-1', day) : 'g-1',
          title: day ? dayTitle(day) : 'Friday',
          subtitle: '',
          isDay: day !== null,
          day,
          done: false,
          tasks: cards,
        },
      ],
    },
  ],
})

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
  /** Правки и отправки доски, источники и их черновики - как их получила IDE (ADR 0259). */
  ops: TrackerOp[]
  sends: TrackerSendRequest[]
  drafts: CalendarSourceDraft[]
  /** Ответ правки и отправки; null - «сделано» с пустым итогом. */
  outcomes: {
    apply: TrackerOutcome | null
    send: TrackerSendOutcome | null
    save: CalendarOutcome | null
  }
  /** Календари аккаунтов Google по коннектору; нет - аккаунт не ответил. */
  googleCalendars: Map<string, { id: string; name: string; primary: boolean }[]>
}

export const fakePlanning = (): FakePlanning => {
  const calls: string[] = []
  const events: CalendarEvent[] = []
  const state = calendarStateOf()
  const boards = new Map<string, TrackerBoard>()
  const comments = new Map<string, TrackerComment[]>()
  const thumbnails = new Map<string, string>()
  const revisions = { calendar: 1, tracker: 1 }
  const ops: TrackerOp[] = []
  const sends: TrackerSendRequest[] = []
  const drafts: CalendarSourceDraft[] = []
  const outcomes: FakePlanning['outcomes'] = { apply: null, send: null, save: null }
  const googleCalendars = new Map<string, { id: string; name: string; primary: boolean }[]>()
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
    ops,
    sends,
    drafts,
    outcomes,
    googleCalendars,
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
        markOverlap: (key: string, seen: boolean) => {
          calls.push(`markOverlap ${key} ${String(seen)}`)

          return Promise.resolve(state)
        },
        save: (draft: CalendarSourceDraft) => {
          drafts.push(draft)

          return Promise.resolve(
            outcomes.save ?? { ok: true as const, state, id: draft.id ?? 'new-source' },
          )
        },
        patch: (id: string, patch: object) => {
          calls.push(`patch ${id} ${JSON.stringify(patch)}`)

          return Promise.resolve(state)
        },
        remove: (id: string) => {
          calls.push(`remove ${id}`)

          return Promise.resolve(state)
        },
        syncOne: (id: string) => {
          calls.push(`syncOne ${id}`)
        },
        googleCalendars: (connectorId: string) => {
          calls.push(`googleCalendars ${connectorId}`)

          const calendars = googleCalendars.get(connectorId)

          return Promise.resolve(
            calendars
              ? { ok: true as const, calendars }
              : { ok: false as const, failure: 'network' as const },
          )
        },
        signIns: () => ({ available: true, entries: [] }),
        browserProfiles: () => ['Max'],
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
        apply: (place: TrackerPlace, op: TrackerOp) => {
          ops.push(op)

          return Promise.resolve(
            outcomes.apply ?? {
              ok: true as const,
              board: boards.get(place.rootPath) ?? boardOf(place.rootPath, []),
              created: op.kind === 'card.create' ? 'card-new' : null,
              removed: [],
              repeated: null,
            },
          )
        },
        send: (place: TrackerPlace, request: TrackerSendRequest) => {
          sends.push(request)

          return Promise.resolve(
            outcomes.send ?? {
              ok: true as const,
              board: boards.get(place.rootPath) ?? boardOf(place.rootPath, []),
              queueId: 'q-new',
              sent: ['c-1'],
              placeholders: [],
            },
          )
        },
      },
    },
  }
}
