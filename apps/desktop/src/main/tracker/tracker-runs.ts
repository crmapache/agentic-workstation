import type { ProviderId } from '@shared/providers'
import { PROVIDER_IDS } from '@shared/providers'
import type {
  QueueHours,
  QueueAction,
  QueueTarget,
  QueueItemText,
  ScenarioQueue,
  ScenarioStartOutcome,
  ScenarioStartRequest,
  QueuePlaceholderRequest,
} from '@shared/scenario-queues'
import { isRunnable, missingInputs } from '@shared/scenario-rules'
import type { Scenario, ScenarioCode, ScenarioScope } from '@shared/scenarios'
import type {
  TrackerCard,
  TrackerRunState,
  TrackerSendOutcome,
  TrackerSendRequest,
} from '@shared/tracker'
import { isInQueue } from '@shared/tracker'
import { queuePlan } from '@shared/tracker-queue-plan'
import { dueKey } from '@shared/tracker-repeat'

import type { RunLink } from './tracker-book'
import { completeCard } from './tracker-complete'
import { TrackerError } from './tracker-fields'
import { groupTitle as groupTitleOf } from './tracker-groups'
import { own, openGroup } from './tracker-guards'
import { flagOf } from './tracker-records'
import { inputsOf, RunTexts } from './tracker-run-texts'
import type { TrackerService } from './tracker-service'
import type { TrackerPlace } from './tracker-spaces'
import { hasOpenSubtasks } from './tracker-subtasks'
import { TrackerTree } from './tracker-tree'
import { cardOf, isSameRound } from './tracker-view'

/**
 * Узкая ручка сценариев: прочитать сценарий, поставить в очередь сценарий или пометку (карточку
 * без сценария), назвать очередь, увидеть её, дать ждущему элементу новый текст карточки.
 */
export type TrackerScenariosPort = {
  fetch: (projectPath: string, id: string, scope: ScenarioScope) => Promise<Scenario | null>
  start: (request: ScenarioStartRequest) => Promise<ScenarioStartOutcome>
  placeholder: (request: QueuePlaceholderRequest) => Promise<ScenarioStartOutcome>
  act: (queueId: string, action: QueueAction) => Promise<ScenarioCode | null>
  queues: () => ScenarioQueue[]
  retext: (queueId: string, itemId: string, text: QueueItemText) => Promise<boolean>
}

/** Сколько живут связи карточек с прошедшими прогонами: дольше статус никому не нужен. */
const KEEP_LINKS_MS = 30 * 24 * 60 * 60 * 1000

/** Карточка к постановке: со сценарием - запрос запуска, без сценария - пометка (request null). */
type Prepared = { card: TrackerCard; request: Omit<ScenarioStartRequest, 'target'> | null }

const isProvider = (value: string): value is ProviderId =>
  (PROVIDER_IDS as readonly string[]).includes(value)

/**
 * Идёт ли карточка колонки в очередь: открытая и не стоящая в очереди. Карточка без сценария,
 * уже стоявшая пометкой в той очереди, куда шлют, туда второй раз не встаёт: повторная отправка
 * колонки (добавили карточку, переслали упавшую) не задваивает пометки.
 */
const isQueueable = (card: TrackerCard, target: QueueTarget): boolean =>
  !card.done &&
  !isInQueue(card.run) &&
  !(!card.scenario && target.kind === 'queue' && card.run?.queueId === target.queueId)

/** Отказы самой очереди, а не исполнителя или папки. */
const QUEUE_CODES: ReadonlySet<ScenarioCode> = new Set(['queueGone', 'queueClosed', 'queueBusy'])

/**
 * Чья карточка отказала. Пометка, открывающая очередь, отказывает за исполнителя и папку первой
 * карточки со сценарием - отказ называет ту; отказ самой очереди (нет, закрыта, занята) - свой.
 */
const refusedCard = (item: Prepared, lead: Prepared | null, code: ScenarioCode): string =>
  item.request || !lead || QUEUE_CODES.has(code) ? item.card.id : lead.card.id

/**
 * Карточки трекера в очередях сценариев (ADR 0101). Отправка проверяет все карточки до первого
 * запуска и ставит их по одной в порядке доски, а ту, которую ждут, - раньше ждущей (ADR 0230):
 * первая открывает очередь (или встаёт в выбранную), остальные - за ней. Связь «карточка → элемент очереди» живёт только на этом
 * компьютере; когда элемент сделан, карточка отмечается выполненной (повторяющаяся - переезжает на
 * следующий срок) - один раз: снятую потом руками галочку очередь назад не ставит. С неотмеченными
 * подзадачами (ADR 0296) карточка остаётся открытой: прогон прошёл, а шаг не сделан или ждёт.
 */
export class TrackerRuns {
  private states = ''
  /** Правка текста карточки в очереди доезжает до её ждущего элемента (ADR 0215). */
  readonly texts: RunTexts

  constructor(
    private readonly tracker: TrackerService,
    private readonly scenarios: TrackerScenariosPort,
    private readonly now: () => number = Date.now,
  ) {
    tracker.setRunState((link) => this.stateOf(link))
    this.texts = new RunTexts(tracker, scenarios)
    this.queuesChanged()
  }

  /** Состояние элемента очереди по связи; gone - элемента или очереди больше нет. */
  stateOf(link: RunLink): TrackerRunState {
    const queue = this.scenarios.queues().find((one) => one.id === link.queueId)
    const item = queue?.items.find((one) => one.id === link.itemId)

    if (!queue || !item) return 'gone'
    // Закрытая очередь (видна, пока жив её worktree) ничего больше не запустит: несделанное в ней
    // не «ждёт», иначе карточка навсегда осталась бы «queued» и не уходила бы снова.
    if (queue.closedAt !== 0 && item.state !== 'done') return 'gone'

    return item.state === 'waiting' && item.refusal ? 'refused' : item.state
  }

  /** Очереди поменялись: учесть сделанное и перерисовать доски, если статусы сдвинулись. */
  queuesChanged() {
    const { book } = this.tracker
    const runs = book.runs()
    const states: string[] = []
    const unclosed: string[] = []
    let settled = false
    let tree: TrackerTree | null = null

    for (const [cardId, link] of Object.entries(runs)) {
      const state = this.stateOf(link)

      states.push(`${cardId}:${state}`)

      if (link.settled) {
        if (this.now() - link.sentAt > KEEP_LINKS_MS) book.setRun(cardId, null)

        continue
      }

      if (state === 'done' && !link.placeholder) {
        const card = book.get(cardId)

        // Повторяющаяся карточка не гаснет, а переезжает на следующий срок - как от галочки.
        // Удалённая тоже отмечается: «Undo» вернёт её сделанной.
        if (card && !flagOf(card, 'done') && isSameRound(card, link)) {
          tree ??= new TrackerTree(book.records())
          if (hasOpenSubtasks(tree, cardId)) unclosed.push(cardId)
          else completeCard(book, tree, card, this.now(), link.sentAt)
        }
      }

      if (state === 'done' || state === 'gone' || state === 'skipped') {
        book.setRun(cardId, { ...link, settled: true })
        settled = true
      }
    }

    const signature = states.join('|')

    if (settled) book.commit()
    else if (signature !== this.states) this.tracker.refresh()

    this.states = signature
    this.letGo(unclosed)
  }

  /**
   * Прогон карточки прошёл, а закрыть её нельзя: осталась подзадача (ADR 0296). Те, кто ждёт её в той
   * же очереди, а за ними и ждущие их возвращаются на доску - как не ушли бы, знай это отправка. Идёт
   * до шага очереди: она зовёт queuesChanged раньше, чем берёт следующий элемент.
   */
  private letGo(unclosed: string[]) {
    if (unclosed.length === 0) return

    const { book } = this.tracker
    const tree = new TrackerTree(book.records())
    const left = [...unclosed]

    // Список растёт по ходу: снятая с очереди сама не будет сделана.
    for (const id of left) {
      const queueId = book.runs()[id]?.queueId

      for (const { id: waiting } of tree.waitingFor(id)) {
        const link = book.runs()[waiting]

        if (!link || link.settled || link.queueId !== queueId || left.includes(waiting)) continue
        if (this.stateOf(link) !== 'waiting') continue

        left.push(waiting)
        void this.scenarios.act(link.queueId, { kind: 'remove', itemId: link.itemId })
      }
    }
  }

  async send(place: TrackerPlace, request: TrackerSendRequest): Promise<TrackerSendOutcome> {
    const spaceId = await this.tracker.spaceOf(place)
    const ctx = {
      book: this.tracker.book,
      spaceId,
      projectPath: place.rootPath,
      now: this.now(),
      local: this.tracker.local(),
      // Отправка в очередь комментариев не пишет: автор и папка файлов ей не нужны.
      author: { kind: 'person' } as const,
      files: null,
    }
    const tree = new TrackerTree(this.tracker.book.records())
    const queueId = request.target.kind === 'queue' ? request.target.queueId : null
    let cards: TrackerCard[]
    let groupTitle: string | null = null

    try {
      if (request.source.kind === 'group') {
        const group = openGroup(ctx, tree, request.source.groupId)

        groupTitle = groupTitleOf(group)
        // Ждущие то, что очередь не сделает раньше них, остаются на доске (ADR 0230).
        cards = queuePlan(
          tree
            .tasks(group.id)
            .map((one) => cardOf(one.record, ctx.local, tree))
            .filter((card) => isQueueable(card, request.target)),
          queueId,
        ).send
      } else {
        const record = own(ctx, tree, request.source.cardId, 'card')
        const card = cardOf(record, ctx.local, tree)

        if (!card.scenario) return { ok: false, code: 'noScenario', cardId: card.id }
        if (isInQueue(card.run)) return { ok: false, code: 'alreadyQueued', cardId: card.id }
        if (queuePlan([card], queueId).waiting.length > 0)
          return { ok: false, code: 'blocked', cardId: card.id }

        cards = [card]
      }
    } catch (error) {
      if (error instanceof TrackerError) return { ok: false, code: error.code, cardId: null }

      throw error
    }

    // Одни пометки - не очередь: запускать в ней нечего.
    if (!cards.some((card) => card.scenario)) {
      return { ok: false, code: 'nothingToSend', cardId: null }
    }

    const prepared = await this.prepare(place.rootPath, cards)

    if (!Array.isArray(prepared)) return prepared

    return this.place(place, request, prepared, groupTitle)
  }

  /**
   * Все карточки проверяются до первого запуска: отказ не оставит полуочереди. Карточка без
   * сценария идёт пометкой на своём месте.
   */
  private async prepare(
    projectPath: string,
    cards: TrackerCard[],
  ): Promise<Prepared[] | Extract<TrackerSendOutcome, { ok: false }>> {
    const prepared: Prepared[] = []

    for (const card of cards) {
      const binding = card.scenario

      if (!binding) {
        prepared.push({ card, request: null })

        continue
      }

      const scenario = await this.scenarios.fetch(projectPath, binding.scenarioId, binding.scope)
      const fail = (code: ScenarioCode) => ({ ok: false as const, code, cardId: card.id })

      if (!scenario) return fail('scenarioGone')
      if (!isRunnable(scenario)) return fail('scenarioBroken')

      const inputs = inputsOf(scenario, { ...card, log: this.tracker.logOf(card.id) })
      const provider = binding.provider ?? scenario.head.provider

      if (missingInputs(scenario, inputs).length > 0) return fail('scenarioMissingInput')
      if (!isProvider(provider)) return fail('providerMissing')

      prepared.push({
        card,
        request: { projectPath, scenarioId: scenario.id, scope: binding.scope, inputs, provider },
      })
    }

    return prepared
  }

  private async place(
    place: TrackerPlace,
    request: TrackerSendRequest,
    prepared: Prepared[],
    groupTitle: string | null,
  ): Promise<TrackerSendOutcome> {
    const { book } = this.tracker
    const sent: string[] = []
    const placeholders: string[] = []
    // Первая карточка со сценарием: её исполнитель готовит worktree очереди, если открывает её
    // пометка, - и её же называет отказ исполнителя или папки.
    const lead = prepared.find((item) => item.request) ?? null
    // «Рядом сразу» для новой очереди - и для карточек за первой: группа, начатая пометкой, иначе
    // отпустила бы папку, пройдя её, и первый сценарий встал бы ждать (ADR 0128).
    const alongside = request.target.kind === 'new' && request.target.alongside === true
    let queueId: string | null = null

    for (const item of prepared) {
      const target: QueueTarget = queueId
        ? { kind: 'queue', queueId, ...(alongside && { alongside }) }
        : request.target
      const hours: { hours?: QueueHours | null } =
        queueId === null && request.target.kind === 'new' ? { hours: request.hours ?? null } : {}
      const outcome: ScenarioStartOutcome = item.request
        ? await this.scenarios.start({ ...item.request, target, ...hours })
        : await this.scenarios.placeholder({
            projectPath: place.rootPath,
            title: item.card.title,
            provider: lead?.request?.provider ?? 'claude',
            target,
            ...hours,
          })

      if (!outcome.ok) {
        if (sent.length > 0) book.commit()

        return { ok: false, code: outcome.code, cardId: refusedCard(item, lead, outcome.code) }
      }

      if (queueId === null && request.target.kind === 'new' && groupTitle) {
        await this.scenarios.act(outcome.queueId, { kind: 'rename', name: groupTitle })
      }

      queueId = outcome.queueId
      book.setRun(item.card.id, {
        queueId,
        itemId: outcome.itemId,
        sentAt: this.now(),
        settled: false,
        due: item.card.due ? dueKey(item.card.due) : null,
        ...(!item.request && { placeholder: true }),
      })

      if (!item.request) {
        placeholders.push(item.card.id)

        continue
      }

      sent.push(item.card.id)

      // Карточка ушла - прежний отказ запуска в срок больше не про неё.
      const auto = book.autoRuns()[item.card.id]

      if (auto?.failure) book.setAutoRun(item.card.id, { ...auto, failure: null })
    }

    return {
      ok: true,
      board: await this.tracker.board(place),
      queueId: queueId ?? '',
      sent,
      placeholders,
    }
  }
}
