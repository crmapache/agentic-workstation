import { basename } from 'node:path'

import { numberedCardsOf } from '@shared/tracker-card-numbers'
import { dateOfDay, todayNumber } from '@shared/tracker-repeat'
import type { WorkspaceState } from '@shared/workspace'

import type { Command } from '@agentic-workstation/remote-protocol/commands'
import type { TrackerNumbersWire } from '@agentic-workstation/remote-protocol/planning-wire-types'

import type { TrackerPlace } from '../../tracker/tracker-spaces'
import type { BridgePorts, PlanningSources } from './bridge-ports'
import { fitCalendar, calendarWire } from './calendar-wire'
import type { Outcome } from './command-ledger'
import { fitCard, commentLog, withThumbnails } from './comments-wire'
import type { Redact } from './fit'
import { done, fail } from './outcomes'
import type { PlanningEditCommand } from './planning-edit-commands'
import type { ProjectKeys } from './project-keys'
import { READ_BUDGET } from './reads-fit'
import type { KeyedBoard } from './tracker-wire'
import { cardWire, findCard, fitBoard, fitTasks, boardWire, openTasks } from './tracker-wire'

/** Чтение календаря и трекера; правка - planning-edit-commands.ts (ADR 0259). */
export type PlanningCommand = Exclude<
  Extract<Command, { name: `calendar.${string}` | `tracker.${string}` }>,
  PlanningEditCommand
>

/** Отказ IDE, у которой календаря и трекера ещё нет (или они не поднялись). */
const UNSUPPORTED = 'notSupported'

/**
 * Как часто чтение календаря с телефона считается «вид открыли» - тем же сроком, что давность
 * прямого источника для окна (STALE_ON_VIEW_MS). Телефон перечитывает период на каждую перемену
 * календаря, а синк - сам перемена: звать viewed на каждое чтение значило бы читать неудачный
 * источник по кругу, пока экран открыт.
 */
export const VIEWED_EVERY_MS = 5 * 60 * 1000

/**
 * Календарь и трекер с телефона (ADR 0232) - только чтение: встречи периода, Sync, доска проекта,
 * карточка и открытые задачи всех досок. Проект - по ключу из тех, что IDE назвала сама; доска,
 * которой у проекта нет, не заводится. Формат часов в ответах - настройка IDE (у календаря он и
 * живёт): срок задачи со временем телефон пишет так же, как окно.
 */
export class PlanningCommands {
  private viewedAt = Number.NEGATIVE_INFINITY

  constructor(
    private readonly ports: BridgePorts,
    private readonly keys: () => ProjectKeys,
    private readonly redact: () => Redact,
    private readonly now: () => number = Date.now,
  ) {}

  async run(command: PlanningCommand): Promise<Outcome> {
    const sources = this.ports.planning?.sources

    if (!sources) return fail('refused', UNSUPPORTED)

    switch (command.name) {
      case 'calendar.events':
        return this.events(sources, command.args.from, command.args.to)
      case 'calendar.sync':
        sources.calendar.sync()

        return done()
      case 'tracker.board':
        return this.board(sources, command.args.projectKey)
      case 'tracker.card':
        return this.card(sources, command.args.projectKey, command.args.cardId)
      case 'tracker.numbers':
        return this.numbers(sources, command.args.projectKey)
      case 'tracker.tasks':
        return this.tasks(sources)
    }
  }

  /**
   * Встречи периода, как сетка окна. Телефон открыл календарь - как открытый вид окна: давно
   * прочитанные прямые источники освежаются (их новое придёт следующей версией), но не чаще
   * VIEWED_EVERY_MS - перечитывание по новой версии вид заново не открывает.
   */
  private events(sources: PlanningSources, from: number, to: number): Outcome {
    const { calendar } = sources
    const now = this.now()

    if (now - this.viewedAt >= VIEWED_EVERY_MS) {
      this.viewedAt = now
      calendar.viewed()
    }

    const { meetings, overlaps } = calendar.meetingsIn(from, to)
    const wire = calendarWire({
      state: calendar.state(),
      meetings,
      overlaps,
      clock: calendar.clockFormat(),
      from,
      to,
    })
    const fitted = fitCalendar(wire, READ_BUDGET, this.redact())

    return fitted ? done(fitted) : fail('failed', 'tooBig')
  }

  private async board(sources: PlanningSources, projectKey: string): Promise<Outcome> {
    const place = this.placeOf(projectKey)

    if (!place) return fail('notFound')

    const board = await sources.tracker.boardIfAny(place)

    const clock = sources.calendar.clockFormat()

    if (!board) return done({ projects: [], clock })

    const today = dateOfDay(todayNumber(this.now()))
    const fitted = fitBoard(boardWire(board, clock, today), today, READ_BUDGET, this.redact())

    return fitted ? done(fitted) : fail('failed', 'tooBig')
  }

  /**
   * Номера карточек доски для ссылок в разговоре (ADR 0313) - без заголовков: подсказки под пальцем
   * нет, и кадра хватает на тысячи карточек.
   */
  private async numbers(sources: PlanningSources, projectKey: string): Promise<Outcome> {
    const place = this.placeOf(projectKey)

    if (!place) return fail('notFound')

    const cards = numberedCardsOf(await sources.tracker.boardIfAny(place))

    return done({
      cards: cards.map(({ number, id }) => ({ number, id })),
    } satisfies TrackerNumbersWire)
  }

  /**
   * Карточка целиком с логом (ADR 0236): текст - в кадр первым, миниатюры картинок, что уже лежат
   * на этом компьютере, - после него, сколько влезет целиком.
   */
  private async card(sources: PlanningSources, projectKey: string, cardId: string) {
    const place = this.placeOf(projectKey)

    if (!place) return fail('notFound')

    const board = await sources.tracker.boardIfAny(place)
    const found = board && findCard(board, cardId)

    if (!found) return fail('notFound')

    const { card } = found
    const scenario = card.scenario
      ? ((
          await this.ports.scenarios.fetch(
            place.rootPath,
            card.scenario.scenarioId,
            card.scenario.scope,
          )
        )?.name ?? null)
      : undefined
    const comments = (await sources.tracker.comments(place, cardId)) ?? []
    const fitted = fitCard(
      {
        ...cardWire(card, found.place, scenario, sources.calendar.clockFormat()),
        groupId: found.groupId,
        ...commentLog(comments),
      },
      READ_BUDGET,
      this.redact(),
    )

    if (!fitted) return fail('failed', 'tooBig')

    // Править на телефоне можно только текст, доехавший ровно таким, как в IDE (ADR 0259).
    const exact = {
      title: fitted.title === card.title,
      subtitle: fitted.subtitle === card.subtitle,
      description: fitted.description === card.description,
    }

    return done(
      await withThumbnails({ ...fitted, exact }, (fileId) =>
        sources.tracker.thumbnail(place, fileId),
      ),
    )
  }

  /**
   * Открытые задачи досок всех проектов, которые телефон видит в списке машины: открытых и
   * недавних. Проект без доски пропускается - доска ему не заводится.
   */
  private async tasks(sources: PlanningSources): Promise<Outcome> {
    const keys = this.keys()
    const { recentProjects, projects } = this.ports.workspace.getState()
    const paths = [
      ...new Set([
        ...projects.map((project) => project.rootPath),
        ...recentProjects.map((project) => project.rootPath),
      ]),
    ]
    const boards: KeyedBoard[] = []

    for (const path of paths) {
      const place = this.placeOf(keys.keyOf(path))
      const board = place ? await sources.tracker.boardIfAny(place) : null

      if (board) boards.push({ projectKey: keys.keyOf(path), board })
    }

    return done(
      fitTasks(openTasks(boards), sources.calendar.clockFormat(), READ_BUDGET, this.redact()),
    )
  }

  private placeOf(projectKey: string): TrackerPlace | null {
    return trackerPlaceFor(this.ports.workspace.getState(), this.keys(), projectKey)
  }
}

/**
 * Доска проекта по ключу: путь, имя и отметка дома - у открытого или недавнего, как у окна
 * (trackerPlaceOf каналов). Ключа, которого IDE не называла, нет. Общее у чтения и правки (ADR 0259).
 */
export const trackerPlaceFor = (
  state: WorkspaceState,
  keys: ProjectKeys,
  projectKey: string,
): TrackerPlace | null => {
  const rootPath = keys.pathOf(projectKey)

  if (!rootPath) return null

  const open = state.projects.find((project) => project.rootPath === rootPath)
  const ref = open ?? state.recentProjects.find((project) => project.rootPath === rootPath)

  return { rootPath, name: ref?.name ?? basename(rootPath), home: open?.home === true }
}
