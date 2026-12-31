import type { TrackerOp, TrackerBoard, TrackerCardRef, TrackerOutcome } from '@shared/tracker'
import type { NumberedCard } from '@shared/tracker-card-numbers'
import { numberedCardsOf } from '@shared/tracker-card-numbers'
import type { TrackerAuthor, TrackerComment } from '@shared/tracker-comments'
import type { TrackerSearchResult } from '@shared/tracker-search'
import type { TrackerSpot } from '@shared/tracker-spot'

import type { FileStore } from '../cloud/file-store'
import type { FileFacts } from '../cloud/file-sync'
import { readRemote } from '../git/git-origin'
import type { TrackerBook } from './tracker-book'
import { logText, commentsOf } from './tracker-comments-view'
import { TrackerError } from './tracker-fields'
import { healFollowUps } from './tracker-follow-ups'
import { healOrphans, healFinished } from './tracker-heal'
import { healHeirs } from './tracker-heirs'
import { healLists } from './tracker-lists-heal'
import { healNumbers, cardWithNumber } from './tracker-numbers'
import { applyOp } from './tracker-ops'
import type { RecordKind, TrackerRecord } from './tracker-records'
import { flagOf } from './tracker-records'
import { searchCards } from './tracker-search'
import type { TrackerPlace } from './tracker-spaces'
import { findSpace, resolveSpace, mergeTwinSpaces } from './tracker-spaces'
import { spotOf } from './tracker-spot'
import { TrackerTree } from './tracker-tree'
import type { CardLocal, RunStateOf } from './tracker-view'
import { boardOf, cardRef, expiredArchives } from './tracker-view'

export type TrackerEvents = {
  /** Доска проекта поменялась (своя правка, облако, очередь сценариев). */
  onBoard: (board: TrackerBoard) => void
  /**
   * Что-то в трекере поменялось - на любой доске, смотрят её в окне или нет. Телефон (ADR 0232)
   * читает доски сам и по этому знаку перечитывает открытый экран.
   */
  onChange?: (() => void) | undefined
}

export type TrackerOptions = {
  book: TrackerBook
  events: TrackerEvents
  now?: () => number
  /** Адрес origin проекта: в тестах - подставной, без git. */
  remoteOf?: (rootPath: string) => Promise<string | null>
  /**
   * Срок архива и запуск карточек в срок - только после markSynced (первой сверки с облаком), а
   * не со старта.
   */
  waitForSync?: boolean
  /** Папка файлов комментариев (ADR 0236); без неё комментарий с файлами не создаётся. */
  files?: FileStore
}

/** Человек в окне IDE: автор правки по умолчанию. */
const PERSON: TrackerAuthor = { kind: 'person' }

/** Как часто трекер сам удаляет листы, пролежавшие в архиве свой срок. */
const PURGE_EVERY_MS = 6 * 60 * 60 * 1000

/**
 * Трекер задач (ADR 0101): доски проектов IDE поверх книги записей. Окно и инструменты MCP
 * правят доску одними и теми же правками (TrackerOp), каждая перемена - новая доска в окно.
 * Доску смотрят по пути проекта: id проекта IDE меняется с каждым открытием папки.
 */
export class TrackerService {
  private readonly now: () => number
  private readonly remoteOf: (rootPath: string) => Promise<string | null>
  /** Проекты, чьи доски уже смотрели: им и шлются перемены. */
  private readonly watched = new Map<string, TrackerPlace>()
  private readonly remotes = new Map<string, Promise<string | null>>()
  private runStateOf: RunStateOf = () => 'gone'
  private fileFacts: () => FileFacts = () => ({
    present: (id) => this.options.files?.has(id) ?? false,
    account: this.book.account,
    problem: () => null,
    stays: this.book.locality(),
  })
  private redraw: ReturnType<typeof setTimeout> | null = null
  private readonly purging: ReturnType<typeof setInterval>
  /**
   * Книга сверена с облаком (или облака нет): можно удалять проекты с вышедшим сроком и запускать
   * карточки в срок - по устаревшей копии машина сделала бы то, что другая уже отменила или
   * сделала.
   */
  private synced: boolean
  private staleSince = 0
  /** Номер перемены трекера: растёт с каждой перерисовкой (ADR 0232). */
  private changes = 0

  constructor(private readonly options: TrackerOptions) {
    this.now = options.now ?? Date.now
    this.remoteOf = options.remoteOf ?? readRemote
    options.book.onChange((change) => {
      // Пришло из облака: двойники пространств и сироты встречных удалений сводятся здесь.
      if (change === 'remote') {
        mergeTwinSpaces(options.book)
        healHeirs(options.book)
        healOrphans(options.book)
      }

      // Продолжения прежних версий - задачи, которые ждут свою задачу (ADR 0230): и пришедшие из
      // облака, и заведённые прежней версией на другом компьютере.
      healFollowUps(options.book)

      // Потоки прежних версий - листами (ADR 0289): пришедшее - только по сверенной копии, у
      // приехавшей по частям недели колонок ещё нет, и перевод принял бы её за канбан. Своё - по
      // целой книге: возвращённый из архива проект переводится сразу и без связи.
      if (this.isSettled || (change === 'local' && options.book.isWhole)) healLists(options.book)

      // Номера (ADR 0229) - после любой перемены: возвращённая карточка без номера получает его
      // сразу. Только по сверенной копии: иначе машина раздала бы номера карточкам, номера
      // которых уже лежат в облаке.
      if (this.isSettled) healNumbers(options.book)
      if (this.isSettled && change === 'remote') healFinished(options.book)

      this.scheduleRedraw()
    })
    this.synced = options.waitForSync !== true
    if (this.synced) options.book.markWhole()
    healFollowUps(options.book)
    // Целая книга переводится сразу, не дожидаясь связи: иначе доска открылась бы пустой.
    if (options.book.isWhole) healLists(options.book)
    if (this.synced) healNumbers(options.book)
    this.purgeExpired()
    this.purging = setInterval(() => this.purgeExpired(), PURGE_EVERY_MS)
    this.purging.unref()
  }

  get book(): TrackerBook {
    return this.options.book
  }

  /**
   * Откуда брать сведения о файлах комментариев (ADR 0236): подключает движок отправки файлов
   * (`TrackerFileSync.facts`). Без него - только где лежат байты.
   */
  setFileFacts(facts: () => FileFacts) {
    this.fileFacts = facts
  }

  /** Откуда брать состояние очереди по карточке: подключает связка со сценариями. */
  setRunState(runStateOf: RunStateOf) {
    this.runStateOf = runStateOf
    this.scheduleRedraw()
  }

  /** Что о карточках знает только этот компьютер - для вида карточки. */
  local(): CardLocal {
    return { runs: this.book.runs(), autoRuns: this.book.autoRuns(), runState: this.runStateOf }
  }

  /** Пространство проекта IDE на этом компьютере (новое, если доски ещё не было). */
  async spaceOf(place: TrackerPlace): Promise<string> {
    const spaceId = resolveSpace(this.book, place, await this.remoteFor(place.rootPath))

    this.watched.set(place.rootPath, place)

    return spaceId
  }

  async board(place: TrackerPlace): Promise<TrackerBoard> {
    return this.boardIn(place.rootPath, await this.spaceOf(place))
  }

  /**
   * Доска проекта, если она у него есть, - без заведения и без привязки (ADR 0232): телефон
   * смотрит доски всех проектов машины, и board завёл бы пустую каждому. null - доски нет.
   */
  async boardIfAny(place: TrackerPlace): Promise<TrackerBoard | null> {
    const spaceId = findSpace(this.book, place, await this.remoteFor(place.rootPath))

    return spaceId ? this.boardIn(place.rootPath, spaceId) : null
  }

  /** Карточки доски с номерами - для ссылок в чате (ADR 0313). Доску не заводит, как boardIfAny. */
  async cardNumbers(place: TrackerPlace): Promise<NumberedCard[]> {
    return numberedCardsOf(await this.boardIfAny(place))
  }

  /** Номер перемены трекера: телефон сверяет его, чтобы перечитать доску или задачи. */
  get revision(): number {
    return this.changes
  }

  /**
   * Проекты IDE этого компьютера, на чьей доске лежит запись (ссылка на карточку из чата, ADR
   * 0113): пути, привязанные к её пространству. Ничего не заводит - board завёл бы доску каждому
   * проекту, где её ищут, и новое пространство ушло бы в облако.
   */
  pathsOf(id: string): string[] {
    const spaceId = new TrackerTree(this.book.records()).spaceOf(id)

    if (!spaceId) return []

    return Object.entries(this.book.bindings())
      .filter(([, bound]) => bound === spaceId)
      .map(([path]) => path)
  }

  /** Место карточки или группы из адреса в чате (ADR 0317) и проекты, где её доска. Ничего не заводит. */
  spot(id: string): { spot: TrackerSpot; paths: string[] } | null {
    const spot = spotOf(new TrackerTree(this.book.records()), id)

    return spot && { spot, paths: this.pathsOf(spot.listId) }
  }

  /** id живой карточки с номером (ADR 0229); null - такой нет. Ничего не заводит, как pathsOf. */
  cardByNumber(number: number): string | null {
    return cardWithNumber(this.book.records(), number)
  }

  /**
   * Живые карточки по id - название, номер и сделана ли: уборке уведомлений (ADR 0290) важно, есть ли
   * ещё дело, к которому ведёт уведомление. Ничего не заводит, как pathsOf.
   */
  cardRefs(ids: readonly string[]): TrackerCardRef[] {
    const tree = new TrackerTree(this.book.records())

    return ids.flatMap((id) => {
      const record = tree.alive(id, 'card')

      return record ? [cardRef(record, flagOf(record, 'done'))] : []
    })
  }

  /**
   * Лог карточки (ADR 0236) по времени; null - на доске проекта такой карточки нет. Доску не
   * заводит: смотрят комментарии карточки, которую уже видели.
   */
  async comments(place: TrackerPlace, cardId: string): Promise<TrackerComment[] | null> {
    const spaceId = findSpace(this.book, place, await this.remoteFor(place.rootPath))
    const tree = new TrackerTree(this.book.records())

    if (!spaceId || !tree.alive(cardId, 'card') || tree.spaceOf(cardId) !== spaceId) return null

    return commentsOf(tree, cardId, this.fileFacts())
  }

  /** Поиск по доске проекта (ADR 0264). Доску не заводит: искать в пустой нечего. */
  async search(place: TrackerPlace, query: string): Promise<TrackerSearchResult> {
    const spaceId = findSpace(this.book, place, await this.remoteFor(place.rootPath))

    return spaceId
      ? searchCards(new TrackerTree(this.book.records()), spaceId, query)
      : { hits: [], total: 0 }
  }

  /**
   * Лог карточки текстом для сценария (ADR 0236): то же, что видит окно, с путями файлов на этом
   * компьютере. Пустая строка - комментариев нет.
   */
  logOf(cardId: string): string {
    const store = this.options.files
    const comments = commentsOf(new TrackerTree(this.book.records()), cardId, this.fileFacts())

    return logText(comments, (file) =>
      store && file.state === 'local' ? store.pathOf(file.id, file.name) : null,
    )
  }

  /**
   * Живая запись нужного вида на доске проекта (файл комментария окну и модели, ADR 0236); null -
   * нет или чужая доска. Доску не заводит.
   */
  async record(place: TrackerPlace, id: string, kind: RecordKind): Promise<TrackerRecord | null> {
    const spaceId = findSpace(this.book, place, await this.remoteFor(place.rootPath))
    const tree = new TrackerTree(this.book.records())
    const record = tree.alive(id, kind)

    return spaceId && record && tree.spaceOf(id) === spaceId ? record : null
  }

  /** Правка доски; отказ - кодом. author - кто правит: человек в окне или ИИ инструментом MCP. */
  async apply(
    place: TrackerPlace,
    op: TrackerOp,
    author: TrackerAuthor = PERSON,
  ): Promise<TrackerOutcome> {
    const spaceId = await this.spaceOf(place)
    const store = this.options.files

    try {
      const done = applyOp(
        {
          book: this.book,
          spaceId,
          projectPath: place.rootPath,
          now: this.now(),
          local: this.local(),
          author,
          files: store
            ? { take: (id) => store.take(id), giveBack: (file) => store.giveBack(file) }
            : null,
        },
        op,
      )

      return { ok: true, board: this.boardIn(place.rootPath, spaceId), ...done }
    } catch (error) {
      if (error instanceof TrackerError) return { ok: false, code: error.code }

      throw error
    }
  }

  /**
   * Книга сверена с облаком: теперь срок архива и запуск в срок считаются по свежим записям.
   * roundStartedAt - начало захода сверки: заход, начатый раньше, чем копия устарела, не в счёт.
   */
  markSynced(roundStartedAt = Number.POSITIVE_INFINITY) {
    if (this.isSettled || roundStartedAt < this.staleSince) return

    this.synced = true
    this.book.markWhole()
    healLists(this.book)
    healNumbers(this.book)
    healFinished(this.book)
    this.purgeExpired()
  }

  /**
   * Копия могла устареть: связь с облаком пропала или компьютер проснулся. Срок архива и запуск
   * в срок ждут следующей сверки - за сон другой компьютер мог сделать карточку или вернуть
   * проект.
   */
  markStale() {
    this.synced = false
    this.staleSince = this.now()
  }

  /** Сверена и лежит целиком: сразу после смены аккаунта его доски ещё в пути. */
  private get isSettled(): boolean {
    return this.synced && this.book.isWhole
  }

  get isSynced(): boolean {
    return this.synced
  }

  /** Перерисовать доски: поменялось то, что видно на карточках, но не в книге (очередь). */
  refresh() {
    this.scheduleRedraw()
  }

  /** Записать книгу на диск сейчас (выход из IDE). */
  async close() {
    clearInterval(this.purging)
    if (this.redraw) clearTimeout(this.redraw)
    await this.book.flush()
  }

  /** Origin проекта - один раз на путь: git читается с диска. */
  private remoteFor(rootPath: string): Promise<string | null> {
    let remote = this.remotes.get(rootPath)

    if (!remote) {
      remote = this.remoteOf(rootPath)
      this.remotes.set(rootPath, remote)
    }

    return remote
  }

  private boardIn(rootPath: string, spaceId: string): TrackerBoard {
    return boardOf(new TrackerTree(this.book.records()), spaceId, rootPath, this.local())
  }

  /** Перемены идут пачками (облако приносит десятки записей) - перерисовка одна. */
  private scheduleRedraw() {
    if (this.redraw) return

    this.redraw = setTimeout(() => {
      this.redraw = null
      this.changes += 1
      this.options.events.onChange?.()

      for (const [rootPath] of this.watched) {
        const spaceId = this.book.binding(rootPath)

        if (spaceId) this.options.events.onBoard(this.boardIn(rootPath, spaceId))
      }
    }, 30)
  }

  private purgeExpired() {
    if (!this.synced) return

    const tree = new TrackerTree(this.book.records())
    const expired = expiredArchives(tree, this.now())

    if (expired.length === 0) return

    for (const id of expired) {
      for (const one of [id, ...tree.descendants(id)]) this.book.write(one, { deleted: true }, true)
    }

    this.book.commit()
  }
}
