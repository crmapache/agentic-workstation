import { randomUUID } from 'node:crypto'

import type {
  SourceSync,
  CalendarEvent,
  CalendarState,
  CalendarSource,
  CalendarOutcome,
  CalendarSourceDraft,
  CalendarSourcePatch,
} from '@shared/calendar'
import { IDLE_SYNC, isAiSourceKind } from '@shared/calendar'
import type { CalendarMeeting, CalendarOverlap } from '@shared/calendar-overlaps'
import { isAhead, meetingsOf, overlapsOf } from '@shared/calendar-overlaps'
import { parseCalendarSettings } from '@shared/calendar-parse'
import type { OverlapView, OverlapBriefOutcome } from '@shared/calendar-review'
import type { CalendarSettings } from '@shared/calendar-settings'
import type { ClockFormat } from '@shared/clock'
import type { InboxItem } from '@shared/inbox'

import { repeatsIn, findMeeting } from './calendar-lookup'
import type { FoundMeeting } from './calendar-lookup'
import { clashedIn, keepMoves, movesBetween } from './calendar-moves'
import { overlapCard, overlapNews } from './calendar-notify'
import { overlapBrief } from './calendar-overlap-brief'
import type { SourceResult } from './calendar-snapshot'
import { syncAfter, sameClockIn, replaceCovered, isSuspiciousEmpty } from './calendar-snapshot'
import { sourceOfDraft } from './calendar-source-draft'
import type { StoredEvents, CalendarStore, StoredCalendar } from './calendar-store'
import { withSource, icsSecretKey, withoutSources } from './calendar-store'
import { touches, keptWindow, directWindow } from './calendar-window'

/** Сколько начал накладок впереди отдавать окну: дальше листать к ним незачем. */
const NEXT_OVERLAPS_MAX = 50

export type CalendarServiceDeps = {
  store: CalendarStore
  now: () => number
  onState: (state: CalendarState) => void
  /** Карточки календаря (накладки, напоминания) - в уведомления IDE. */
  post: (item: InboxItem) => void
  zone: () => string
  /** Формат часов IDE (Settings → Appearance, ADR 0206): время в карточках календаря. */
  clockFormat: () => ClockFormat
}

/** Только то, что можно держать в памяти часов календаря: напоминания и утренний синк. */
export type CalendarMarks = Pick<StoredCalendar, 'reminded' | 'morningOn'>

/**
 * Календарь звонков (ADR 0114, 0116): источники, снимки их событий, настройки, объявленные и
 * просмотренные накладки, история переносов. Владелец данных - здесь; окну - состоянием после
 * каждой перемены, события и накладки - запросом. Читает источники движок синка
 * (calendar-sync.ts) и приносит прочитанное в applyRead.
 */
export class CalendarService {
  private revision = 0
  /** Непросмотренные накладки впереди: счётчик на кнопке и начала - окну листать к следующей. */
  private upcoming: number[] = []
  private readonly phases = new Map<string, Exclude<SourceSync['phase'], 'idle'>>()

  private constructor(
    private calendar: StoredCalendar,
    private events: StoredEvents,
    private readonly deps: CalendarServiceDeps,
  ) {
    this.upcoming = this.upcomingStarts()
  }

  static async load(deps: CalendarServiceDeps): Promise<CalendarService> {
    const { calendar, events } = await deps.store.load()

    return new CalendarService(calendar, events, deps)
  }

  state(): CalendarState {
    return {
      sources: this.calendar.sources.map((source) => {
        const sync = this.calendar.sync[source.id] ?? IDLE_SYNC
        const phase = this.phases.get(source.id)

        return { ...source, sync: phase ? { ...sync, phase } : sync }
      }),
      settings: this.calendar.settings,
      revision: this.revision,
      upcomingOverlaps: this.upcoming.length,
      nextOverlaps: this.upcoming.slice(0, NEXT_OVERLAPS_MAX),
      seenOverlaps: Object.keys(this.calendar.seen),
      vault: this.deps.store.vault.available,
    }
  }

  get settings(): CalendarSettings {
    return this.calendar.settings
  }

  get sources(): readonly CalendarSource[] {
    return this.calendar.sources
  }

  /** Приехавшие, которых здесь не захотели: на других компьютерах они остаются. */
  get hidden(): readonly string[] {
    return this.calendar.hidden
  }

  /** Источники, которые здесь можно читать: приехавшим (ADR 0280) ещё не дали входа. */
  get readable(): readonly CalendarSource[] {
    return this.calendar.sources.filter((source) => !source.needsSetup)
  }

  /** Формат часов IDE на момент карточки: правка в Settings действует со следующей. */
  get clockFormat(): ClockFormat {
    return this.deps.clockFormat()
  }

  get marks(): CalendarMarks {
    return { reminded: this.calendar.reminded, morningOn: this.calendar.morningOn }
  }

  source(id: string): CalendarSource | null {
    return this.calendar.sources.find((source) => source.id === id) ?? null
  }

  /** Когда источник читался удачно; null - ещё ни разу. */
  lastOkAt(id: string): number | null {
    return this.calendar.sync[id]?.lastOkAt ?? null
  }

  /** В каком поясе ИИ прочитал часы календаря в прошлый раз; не читал - null. */
  lastZone(id: string): string | null {
    return this.calendar.sync[id]?.zone ?? null
  }

  /** Полная ссылка ICS из хранилища; нет - null. */
  icsUrl(id: string): string | null {
    return this.deps.store.vault.get(icsSecretKey(id))
  }

  /** События видимых источников, задевающие период. */
  eventsIn(from: number, to: number): CalendarEvent[] {
    const window = { from, to }

    return this.calendar.sources
      .filter((source) => source.visible)
      .flatMap((source) => this.events.bySource[source.id] ?? [])
      .filter((event) => touches(window, event.start, event.end))
      .sort((a, b) => a.start - b.start)
  }

  /** Встречи и накладки периода - по тем же правилам, что сетка окна. */
  meetingsIn(
    from: number,
    to: number,
  ): { meetings: CalendarMeeting[]; overlaps: CalendarOverlap[] } {
    const order = this.calendar.sources.map((source) => source.id)
    const meetings = meetingsOf(this.eventsIn(from, to), order)
    const counts = (id: string) => this.source(id)?.inOverlaps === true

    return { meetings, overlaps: overlapsOf(meetings, counts) }
  }

  /** Встреча по ключу события из ссылки (ADR 0258), и в спрятанном календаре; нет - null. */
  meetingOf(key: string): FoundMeeting | null {
    return findMeeting(Object.values(this.events.bySource).flat(), key, (from, to) =>
      this.meetingsIn(from, to),
    )
  }

  /** Накладки впереди (до конца окна прямых источников) с обеими встречами и отметкой «видел». */
  overlapsAhead(): OverlapView[] {
    const now = this.deps.now()
    const { meetings, overlaps } = this.meetingsIn(now, directWindow(now).to)
    const byKey = new Map(meetings.map((meeting) => [meeting.key, meeting]))

    return overlaps.flatMap((overlap) => {
      const a = byKey.get(overlap.a)
      const b = byKey.get(overlap.b)

      return isAhead(overlap, now) && a && b
        ? [{ ...overlap, a, b, seen: overlap.key in this.calendar.seen }]
        : []
    })
  }

  /** Отметить накладку просмотренной или снять отметку. Перенос встречи даёт новую накладку. */
  async markOverlap(key: string, seen: boolean): Promise<CalendarState> {
    const { [key]: _was, ...rest } = this.calendar.seen
    const overlap = this.overlapsAhead().find((one) => one.key === key)

    this.calendar = {
      ...this.calendar,
      seen: seen && overlap ? { ...rest, [key]: overlap.end } : rest,
    }
    this.upcoming = this.upcomingStarts()
    await this.persist()

    return this.state()
  }

  /** Разбор накладки для чата ИИ; накладки уже нет (перенесли, прошла) - отказ. */
  overlapBrief(key: string): OverlapBriefOutcome {
    const view = this.overlapsAhead().find((one) => one.key === key)

    if (!view) return { ok: false }

    return {
      ok: true,
      ...overlapBrief({
        view,
        sources: this.calendar.sources,
        moves: this.calendar.moves,
        repeats: repeatsIn(this.events.bySource, keptWindow(this.deps.now())),
        settings: this.calendar.settings,
        zone: this.deps.zone(),
      }),
    }
  }

  /**
   * Новый источник или правка. changed - движку пора прочитать заново. Снимок стирается, только когда
   * это уже другой календарь; пояс календаря поправили - прежние встречи встают по нему же.
   */
  async save(draft: CalendarSourceDraft): Promise<{ outcome: CalendarOutcome; changed: boolean }> {
    const previous = draft.id ? this.source(draft.id) : null

    if (draft.id && !previous) return { outcome: { ok: false, code: 'not-found' }, changed: false }

    const id = previous?.id ?? randomUUID()
    const result = await sourceOfDraft(draft, previous, id, this.deps.store.vault)

    if (!result.ok) return { outcome: result, changed: false }

    const { source, changed, replaced } = result
    const readIn = this.lastZone(id)
    const zone = 'timeZone' in source ? source.timeZone : null

    this.calendar = {
      ...withSource(this.calendar, source),
      sync: replaced ? { ...this.calendar.sync, [id]: IDLE_SYNC } : this.calendar.sync,
    }

    if (replaced) await this.replaceEvents(id, [])
    else if (readIn && zone && readIn !== zone) await this.rezone(id, readIn, zone)
    await this.persist()

    return { outcome: { ok: true, state: this.state(), id }, changed }
  }

  /** Источник, каким он стал на другом компьютере аккаунта; входа и адреса он не меняет. */
  async adopt(source: CalendarSource): Promise<void> {
    this.calendar = withSource(this.calendar, source)
    await this.persist()
  }

  async patch(id: string, patch: CalendarSourcePatch): Promise<CalendarState> {
    const source = this.source(id)

    if (source) this.calendar = withSource(this.calendar, { ...source, ...patch })
    this.revision += 1
    this.upcoming = this.upcomingStarts()
    await this.persist()

    return this.state()
  }

  /**
   * Человек убрал источник. Приехавший с другого компьютера и здесь не подключённый - только отсюда:
   * там он работает (ADR 0280).
   */
  async remove(id: string): Promise<CalendarState> {
    if (this.source(id)?.needsSetup)
      this.calendar = { ...this.calendar, hidden: [...this.calendar.hidden, id] }
    await this.drop([id])

    return this.state()
  }

  /** Источники уходят со входом и снимком. */
  async drop(ids: readonly string[]): Promise<void> {
    if (ids.length === 0) return

    this.calendar = withoutSources(this.calendar, ids)
    for (const id of ids) {
      this.phases.delete(id)
      await this.deps.store.vault.set(icsSecretKey(id), null).catch(() => undefined)
      await this.replaceEvents(id, null)
    }
    await this.persist()
  }

  async setSettings(patch: Partial<CalendarSettings>): Promise<CalendarState> {
    this.calendar = {
      ...this.calendar,
      settings: parseCalendarSettings(patch, this.calendar.settings),
    }
    await this.persist()

    return this.state()
  }

  /** Отметки часов календаря (напоминания, утренний синк): на диск, окну они не нужны. */
  async setMarks(marks: Partial<CalendarMarks>): Promise<void> {
    this.calendar = { ...this.calendar, ...marks }
    await this.deps.store.writeCalendar(this.calendar)
  }

  /** Фаза синка источника (очередь, идёт, экран ждёт человека); null - стоит. Окну - сразу. */
  setPhase(id: string, phase: Exclude<SourceSync['phase'], 'idle'> | null): void {
    if (phase) this.phases.set(id, phase)
    else this.phases.delete(id)

    this.deps.onState(this.state())
  }

  /** Прочитанное источником: переносы, новый снимок, синк, накладки - и окну. */
  async applyRead(id: string, result: SourceResult): Promise<void> {
    const source = this.source(id)

    this.phases.delete(id)

    if (!source) return

    const now = this.deps.now()
    const previous = this.events.bySource[id] ?? []
    const snapshot = result.ok
      ? replaceCovered(previous, result.events, result.covered, keptWindow(now))
      : previous
    const warned =
      result.ok && result.byAi && isSuspiciousEmpty(previous, result.events, result.covered)
    const zone = this.lastZone(id)
    // Тот же календарь, прочитанный в другом поясе: встречи сдвинулись все, но никто их не переносил.
    const isRezoned =
      result.ok && zone !== null && result.zone !== undefined && result.zone !== zone
    // Пустой подозрительный ответ ИИ - не повод записать все встречи удалёнными.
    const moves =
      result.ok && !warned && !isRezoned
        ? movesBetween({
            previous,
            next: snapshot,
            covered: result.covered,
            now,
            byTitle: isAiSourceKind(source.kind),
            clashed: clashedIn(this.overlapsAhead().filter((view) => view.end > now)),
          })
        : []

    this.calendar = {
      ...this.calendar,
      sync: {
        ...this.calendar.sync,
        [id]: syncAfter(this.calendar.sync[id] ?? IDLE_SYNC, result, snapshot, warned, now),
      },
      moves: moves.length ? keepMoves(this.calendar.moves, moves, now) : this.calendar.moves,
    }

    if (result.ok) await this.replaceEvents(id, snapshot)

    this.announce(now)
    await this.persist()
  }

  /** Начала непросмотренных накладок впереди, по порядку. */
  private upcomingStarts(): number[] {
    return this.overlapsAhead()
      .filter((view) => !view.seen)
      .map((view) => view.start)
      .sort((a, b) => a - b)
  }

  /**
   * Новые накладки - одной карточкой, если человек их хочет; объявленные запоминаются, отметки
   * «видел» у прошедших забываются.
   */
  private announce(now: number): void {
    const ahead = this.overlapsAhead()
    const { fresh, notified } = overlapNews(ahead, this.calendar.notified, now)
    const seen = Object.fromEntries(
      Object.entries(this.calendar.seen).filter(([, end]) => end > now),
    )

    this.calendar = { ...this.calendar, notified, seen }
    this.upcoming = this.upcomingStarts()

    if (fresh.length && this.calendar.settings.notifyOverlaps) {
      this.deps.post(overlapCard(fresh, this.calendar.sources, this.deps.clockFormat()))
    }
  }

  /** Часы календаря были прочитаны не в том поясе: те же часы - в верном. */
  private async rezone(id: string, from: string, to: string): Promise<void> {
    const events = this.events.bySource[id] ?? []

    this.calendar = {
      ...this.calendar,
      sync: { ...this.calendar.sync, [id]: { ...(this.calendar.sync[id] ?? IDLE_SYNC), zone: to } },
    }
    await this.replaceEvents(
      id,
      events.map((event) => sameClockIn(event, from, to)),
    )
  }

  /** Снимок источника; null - стереть. Ревизия растёт: окно перечитает свой период. */
  private async replaceEvents(id: string, events: CalendarEvent[] | null): Promise<void> {
    const { [id]: _old, ...rest } = this.events.bySource

    this.events = { version: 1, bySource: events ? { ...rest, [id]: events } : rest }
    this.revision += 1
    this.upcoming = this.upcomingStarts()
    await this.deps.store.writeEvents(this.events)
  }

  private async persist(): Promise<void> {
    this.deps.onState(this.state())
    await this.deps.store.writeCalendar(this.calendar)
  }
}
