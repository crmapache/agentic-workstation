import { setTimeout as delay } from 'node:timers/promises'

import type { TrackerOp, TrackerCardFields } from '@shared/tracker'

import type { Command, CommandArgs } from '@agentic-workstation/remote-protocol/commands'
import { PLANNING_EDIT_ARGS } from '@agentic-workstation/remote-protocol/planning-edit-commands'
import type { TrackerEdit } from '@agentic-workstation/remote-protocol/planning-edit-commands'

import type { BridgePorts, PlanningSources } from './bridge-ports'
import { draftOfEdit, optionsWire, sourceFormWire } from './calendar-sources-wire'
import type { GoogleCalendarList } from './calendar-sources-wire'
import type { Outcome } from './command-ledger'
import type { Redact } from './fit'
import { fitValue } from './fit'
import { done, fail } from './outcomes'
import { trackerPlaceFor } from './planning-commands'
import type { ProjectKeys } from './project-keys'
import { READ_BUDGET } from './reads-fit'

export type PlanningEditCommand = Extract<Command, { name: keyof typeof PLANNING_EDIT_ARGS }>

/** Правка трекера и источников календаря с телефона (ADR 0259). */
export const isPlanningEdit = (command: Command): command is PlanningEditCommand =>
  Object.hasOwn(PLANNING_EDIT_ARGS, command.name)

/** Отказ IDE, у которой календаря и трекера ещё нет (или они не поднялись). */
const UNSUPPORTED = 'notSupported'

/**
 * Сколько помнятся календари аккаунта Google для формы: экран источников перечитывается на каждую
 * перемену календаря (синк - тоже перемена), а список календарей аккаунта - запрос в Google.
 */
export const GOOGLE_CALENDARS_KEPT_MS = 5 * 60 * 1000

/**
 * Сколько список источников ждёт календари аккаунта: Google отвечает за секунды, а форма без
 * них всё равно работает (основной календарь). Не дождались - спросят снова через минуту.
 */
export const GOOGLE_CALENDARS_PATIENCE_MS = 8_000

const RETRY_AFTER_MS = 60_000

type EditFields = Extract<TrackerEdit, { kind: 'card.update' }>['fields']

/**
 * Поля карточки окну - только названные: неназванное правка оставляет как было. Приоритет протокол
 * уже сузил до 1-4, остальное проверит сама правка (tracker-fields.ts).
 */
const cardFields = (fields: EditFields): Partial<TrackerCardFields> =>
  Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined))

/** Правка доски с телефона - правкой окна (TrackerOp); комментарий - запись лога (ADR 0236). */
const trackerOpOf = (edit: TrackerEdit): TrackerOp => {
  switch (edit.kind) {
    case 'card.create':
      return {
        kind: 'card.create',
        groupId: edit.groupId,
        beforeId: null,
        fields: { ...cardFields(edit.fields), title: edit.fields.title },
      }
    case 'card.update':
      return {
        kind: 'card.update',
        id: edit.cardId,
        fields: cardFields(edit.fields),
        ...(edit.finish && { finish: true }),
      }
    case 'card.move':
      return {
        kind: 'card.move',
        id: edit.cardId,
        groupId: edit.groupId,
        beforeId: edit.beforeId,
        ...(edit.finish && { finish: true }),
      }
    case 'subtask.mark':
      return { kind: 'subtask.update', id: edit.subtaskId, fields: { done: edit.done } }
    case 'subtask.add':
      return { kind: 'subtask.create', cardId: edit.cardId, items: [{ text: edit.text }] }
    case 'comment.add':
      return { kind: 'comment.create', cardId: edit.cardId, text: edit.text }
  }
}

/**
 * Правка трекера и календаря с телефона (ADR 0259) - теми же путями, что каналы окна: доска -
 * TrackerService.apply и TrackerRuns.send от имени человека, источники календаря - сервис и синк
 * календаря. Доску проекту, у которого её нет, правка не заводит: на телефоне такой доски не видно,
 * и править в ней нечего.
 */
export class PlanningEditCommands {
  private readonly googleCalendars = new Map<string, { at: number; list: GoogleCalendarList }>()

  constructor(
    private readonly ports: BridgePorts,
    private readonly keys: () => ProjectKeys,
    private readonly redact: () => Redact,
    private readonly now: () => number = Date.now,
  ) {}

  async run(command: PlanningEditCommand): Promise<Outcome> {
    const sources = this.ports.planning?.sources

    if (!sources) return fail('refused', UNSUPPORTED)

    switch (command.name) {
      case 'tracker.apply':
        return this.apply(sources, command.args)
      case 'tracker.send':
        return this.send(sources, command.args)
      case 'calendar.markOverlap':
        await sources.calendar.markOverlap(command.args.key, command.args.seen)

        return done()
      case 'calendar.sources':
        return this.sources(sources)
      case 'calendar.saveSource':
        return this.save(sources, command.args)
      default:
        return this.sourceAction(sources, command)
    }
  }

  private async apply(
    sources: PlanningSources,
    args: CommandArgs<'tracker.apply'>,
  ): Promise<Outcome> {
    const place = await this.boardPlace(sources, args.projectKey)

    if (!place) return fail('notFound')

    const outcome = await sources.tracker.apply(place, trackerOpOf(args.op))

    if (!outcome.ok) return fail(outcome.code === 'notFound' ? 'notFound' : 'refused', outcome.code)

    return done({
      created: outcome.created,
      repeated: outcome.repeated ? { ...outcome.repeated.due } : null,
    })
  }

  private async send(
    sources: PlanningSources,
    args: CommandArgs<'tracker.send'>,
  ): Promise<Outcome> {
    const place = await this.boardPlace(sources, args.projectKey)

    if (!place) return fail('notFound')

    const outcome = await sources.tracker.send(place, { source: args.source, target: args.target })

    if (!outcome.ok) return fail('refused', outcome.code)

    return done({
      queueId: outcome.queueId,
      sent: outcome.sent.length + outcome.placeholders.length,
    })
  }

  /** Источники с полями формы и из чего выбирать - в кадр, без папок машины в текстах. */
  private async sources(sources: PlanningSources): Promise<Outcome> {
    const { calendar } = sources
    const state = calendar.state()
    const connectors = this.ports.connectors.list()

    await this.loadGoogleCalendars(
      sources,
      connectors.filter((one) => one.kind === 'calendar').map((one) => one.id),
    )

    const wire = {
      sources: state.sources.map(sourceFormWire),
      options: optionsWire({
        connectors,
        calendarsOf: (connectorId) => this.googleCalendars.get(connectorId)?.list ?? [],
        profiles: calendar.browserProfiles(),
        signIns: calendar.signIns().entries,
      }),
      vault: state.vault,
    }
    const fitted = fitValue(wire, READ_BUDGET, this.redact())

    return fitted ? done(fitted) : fail('failed', 'tooBig')
  }

  private async save(
    sources: PlanningSources,
    args: CommandArgs<'calendar.saveSource'>,
  ): Promise<Outcome> {
    const { source } = args
    const previous = source.id
      ? (sources.calendar.state().sources.find((one) => one.id === source.id) ?? null)
      : null

    if (source.id && !previous) return fail('notFound')
    // Новый ICS - только со ссылкой: пустая ссылка значит «прежняя», а прежней нет.
    if (source.kind === 'ics' && !source.url.trim() && previous?.kind !== 'ics') {
      return fail('refused', 'invalid')
    }

    const draft = draftOfEdit(source, previous)

    if (!draft) return fail('refused', 'invalid')

    const outcome = await sources.calendar.save(draft)

    return outcome.ok ? done() : fail('refused', outcome.code)
  }

  /** Видимость, удаление и синк одного источника - только того, что есть в календаре. */
  private async sourceAction(
    sources: PlanningSources,
    command: Extract<
      PlanningEditCommand,
      { name: 'calendar.patchSource' | 'calendar.removeSource' | 'calendar.syncSource' }
    >,
  ): Promise<Outcome> {
    const { calendar } = sources
    const { sourceId } = command.args

    if (!calendar.state().sources.some((one) => one.id === sourceId)) return fail('notFound')

    switch (command.name) {
      case 'calendar.patchSource': {
        const { visible, inOverlaps } = command.args

        await calendar.patch(sourceId, {
          ...(visible !== undefined && { visible }),
          ...(inOverlaps !== undefined && { inOverlaps }),
        })

        return done()
      }
      case 'calendar.removeSource':
        await calendar.remove(sourceId)

        return done()
      case 'calendar.syncSource':
        calendar.syncOne(sourceId)

        return done()
    }
  }

  /**
   * Календари аккаунтов Google - из памяти, если свежие: экран источников перечитывается на каждую
   * перемену календаря. Аккаунт не ответил - пусто, форма предложит основной.
   */
  private async loadGoogleCalendars(sources: PlanningSources, connectorIds: readonly string[]) {
    const now = this.now()
    const stale = connectorIds.filter(
      (id) => now - (this.googleCalendars.get(id)?.at ?? -Infinity) > GOOGLE_CALENDARS_KEPT_MS,
    )

    await Promise.all(
      stale.map(async (id) => {
        const outcome = await Promise.race([
          sources.calendar.googleCalendars(id).catch(() => null),
          delay(GOOGLE_CALENDARS_PATIENCE_MS, null),
        ])
        // Не ответил - пусто, но ненадолго: аккаунт мог просто задуматься.
        const at = outcome?.ok ? now : now - GOOGLE_CALENDARS_KEPT_MS + RETRY_AFTER_MS

        this.googleCalendars.set(id, { at, list: outcome?.ok ? outcome.calendars : [] })
      }),
    )
  }

  /** Доска проекта по ключу - только если она уже есть: правка с телефона её не заводит. */
  private async boardPlace(sources: PlanningSources, projectKey: string) {
    const place = trackerPlaceFor(this.ports.workspace.getState(), this.keys(), projectKey)

    return place && (await sources.tracker.boardIfAny(place)) ? place : null
  }
}
