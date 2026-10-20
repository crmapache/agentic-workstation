import type { Conversation, PendingRequest, RequestResponse } from '@shared/claude'
import type { FeedPatch } from '@shared/claude-feed'

import type { CliMessage } from '../../claude/cli/cli-messages'
import type { Seen, Decision, PushReason } from './conversation-diff'
import { blankSeen, currentFacts, diffConversation } from './conversation-diff'
import type { TailBudget } from './journal'
import { stamp, Journal, strandOf, PHONE_TAIL } from './journal'
import type { EchoInput } from './shell-messages'
import {
  promptEcho,
  agentMessage,
  errorMessage,
  statusMessage,
  streamingText,
  contextMessage,
  replayFinished,
  restoreStarted,
  rewoundMessage,
  fastModeMessage,
  restoreFinished,
  permissionMessage,
} from './shell-messages'
import { StreamFold } from './stream-fold'
import { openingPage, parsedLines } from './transcript-replay'

/** Что мосту нужно от разговоров: список и вопросы каждого целиком. */
export type BridgeHost = {
  conversations: () => Conversation[]
  held: (conversationId: string) => PendingRequest[]
}

/** Куда мост отдаёт сказанное: агенту удалённого доступа. */
export type BridgeOutput = {
  deliver: (conversationId: string, messages: string[]) => void
  inventoryChanged: () => void
  push: (conversationId: string, reason: PushReason, target: string) => void
}

type Lane = {
  journal: Journal
  stream: StreamFold
  seen: Seen
  meta: Conversation
  /** Журнал начат с транскрипта (или разговор родился при нас и прошлого нет). */
  seeded: boolean | Promise<void>
  /** Сообщения человека, уже сказанные эхом, - по id элемента ленты (он же uuid). */
  echoed: Set<string>
  /** Сообщения с телефона, ждущие своего эха: куски и id - обратно телефону. */
  phonePrompts: EchoInput[]
}

/** Сообщение человека старше этого - из прочитанного транскрипта, а не только что отправленное. */
const FRESH_ECHO_MS = 30_000

/** Ответ человека на разрешение - словом карточки телефона. */
const PERMISSION_OUTCOMES = { allow: 'once', allowAlways: 'always', deny: 'deny' } as const

const LIMIT =
  /(rate|usage|quota)[ -]?limit|limit (reached|exceeded|is used up)|out of (usage|credits)/i

/**
 * Мост между разговорами IDE и протоколом панели ACC: по журналу на разговор, в
 * котором лежит ровно то, что панель ACC получила бы от своего хоста, - строки CLI,
 * эхо сообщений, статус, вопросы. Телефон гонит их через тот же редьюсер, что и панель,
 * поэтому лента на телефоне - та же, что в плагине.
 */
export class ShellBridge {
  private readonly lanes = new Map<string, Lane>()
  private readonly wires = new Map<string, string>()
  private readonly decisions = new Map<string, Decision>()

  constructor(
    private readonly host: BridgeHost,
    private readonly output: BridgeOutput,
    private readonly clock: () => number = Date.now,
  ) {}

  /** Имя разговора на проводе: id вкладки, а для открытого с телефона - имя, данное телефоном. */
  wireOf(conversationId: string): string {
    return this.wires.get(conversationId) ?? conversationId
  }

  conversationOf(wire: string): string | null {
    for (const [conversationId, alias] of this.wires) if (alias === wire) return conversationId

    return this.host.conversations().some((meta) => meta.id === wire) ? wire : null
  }

  /** Вкладка, открытая по просьбе телефона: дальше она для всех зовётся его именем. */
  alias(conversationId: string, wire: string): void {
    if (wire && wire !== conversationId) this.wires.set(conversationId, wire)
  }

  lastSeq(conversationId: string): number {
    return this.lanes.get(conversationId)?.journal.lastSeq() ?? 0
  }

  seenOf(conversationId: string): Seen | null {
    return this.lanes.get(conversationId)?.seen ?? null
  }

  /** Состояние разговоров поменялось: сказать перемены и позвать, если есть за чем. */
  onChange(): void {
    const metas = this.host.conversations()
    const alive = new Set(metas.map((meta) => meta.id))
    let inventory = false

    for (const id of this.lanes.keys()) {
      if (alive.has(id)) continue

      this.lanes.delete(id)
      this.wires.delete(id)
      inventory = true
    }

    for (const meta of metas) inventory = this.diff(meta) || inventory

    if (inventory) this.output.inventoryChanged()
  }

  /** Строка CLI: дельты печатаемого ответа - живыми, остальное - в журнал. */
  onCli(conversationId: string, message: CliMessage): void {
    const lane = this.laneOf(conversationId)

    if (!lane) return

    const wire = this.wireOf(conversationId)

    if (lane.stream.accept(message))
      return this.output.deliver(conversationId, [agentMessage(wire, message)])

    this.record(conversationId, lane, agentMessage(wire, message), strandOf(message))

    const text = typeof message['result'] === 'string' ? message['result'] : ''

    if (message.type === 'result' && message['is_error'] === true && LIMIT.test(text)) {
      this.output.push(conversationId, 'rateLimit', '')
    }
  }

  /** Сообщение человека появилось в ленте: телефону - эхом, с его кусками, если оно с телефона. */
  onFeedPatch(patch: FeedPatch): void {
    const lane = this.laneOf(patch.conversationId)

    if (!lane) return

    for (const item of patch.upserts) {
      if (item.kind !== 'user' || lane.echoed.has(item.id)) continue

      lane.echoed.add(item.id)

      if (item.time > 0 && this.clock() - item.time > FRESH_ECHO_MS) continue

      const index = lane.phonePrompts.findIndex((prompt) => prompt.text.trim() === item.text.trim())
      const phone = index >= 0 ? lane.phonePrompts.splice(index, 1)[0] : undefined
      const auto = item.auto === 'unknown' ? undefined : item.auto
      const echo: EchoInput = {
        ...phone,
        uuid: item.id,
        text: item.text,
        steering: item.steering,
        auto,
      }

      this.record(patch.conversationId, lane, promptEcho(this.wireOf(patch.conversationId), echo))
    }
  }

  /** Сообщение пришло с телефона: его эхо понесёт куски и id телефона. */
  notePhonePrompt(conversationId: string, prompt: Omit<EchoInput, 'uuid' | 'steering'>): void {
    const lane = this.laneOf(conversationId)

    if (lane)
      lane.phonePrompts = [
        ...lane.phonePrompts.slice(-15),
        { ...prompt, uuid: '', steering: false },
      ]
  }

  /**
   * Разговор обрезан откатом (с любой двери): журнал режется с сообщения, а запись об этом
   * встаёт следом - и тем, кто смотрит сейчас, и тем, кто догонит потом (как cutBack в ACC).
   * Печатаемый ответ принадлежал отрезанному ходу.
   */
  onRewound(conversationId: string, messageId: string): void {
    const lane = this.laneOf(conversationId)

    if (!lane) return

    const fromSeq = lane.journal.cutFrom(`"uuid":${JSON.stringify(messageId)}`)

    lane.stream.clear()
    this.record(
      conversationId,
      lane,
      rewoundMessage(this.wireOf(conversationId), messageId, fromSeq),
    )
  }

  /** Сказать в ленту разговора строку ошибки (слова - кодом, который телефон переводит сам). */
  sayError(conversationId: string, message: string): void {
    const lane = this.laneOf(conversationId)

    if (lane) this.record(conversationId, lane, errorMessage(this.wireOf(conversationId), message))
  }

  /** Чем решили вопрос через дверь окна или телефона: карточка скажет это, а не «снято». */
  onRespond(requestId: string, response: RequestResponse): void {
    const decision: Decision =
      response.kind === 'permission'
        ? { kind: 'permission', outcome: PERMISSION_OUTCOMES[response.decision.behavior] }
        : response.kind === 'plan'
          ? { kind: 'plan', approved: response.approved }
          : { kind: 'question', outcome: 'answered' }

    this.decisions.set(requestId, decision)
  }

  /**
   * Догнать одно устройство: всё после его номера (или конец разговора, если номер
   * старше журнала), сложенный печатаемый ответ и выбранное сейчас.
   */
  async catchUp(
    conversationId: string,
    since: number,
    budget: TailBudget = PHONE_TAIL,
  ): Promise<string[]> {
    const lane = this.laneOf(conversationId)

    if (!lane) return []

    await this.seed(conversationId, lane)

    const wire = this.wireOf(conversationId)
    const from = lane.journal.wiped(since) ? 0 : Math.max(0, since)
    const tail = lane.journal.tail(from, budget)
    const { usage } = lane.meta
    const batch = [restoreStarted(wire, from, tail.truncated)]

    if ((from === 0 || tail.truncated) && usage.contextWindow > 0) {
      batch.push(contextMessage(wire, usage.contextTokens, usage.contextWindow))
    }

    // Быстрый режим - до хвоста: лента судит «не включился» по нему и по словам CLI в ходах.
    if (lane.meta.fastMode !== undefined) batch.push(fastModeMessage(wire, lane.meta.fastMode))

    batch.push(...tail.entries.map((entry) => stamp(entry.json, entry.seq, entry.at)))

    if (!lane.stream.isEmpty)
      batch.push(streamingText(wire, lane.stream.folded.text, lane.stream.folded.thinking))

    batch.push(
      restoreFinished(wire, lane.journal.lastSeq()),
      ...currentFacts(wire, lane.seen, lane.meta),
    )

    return batch
  }

  private laneOf(conversationId: string): Lane | null {
    const known = this.lanes.get(conversationId)

    if (known) return known

    const meta = this.host.conversations().find((item) => item.id === conversationId)

    if (!meta) return null

    this.diff(meta)

    return this.lanes.get(conversationId) ?? null
  }

  /** Сказать перемены одного разговора; true - список на телефоне устарел. */
  private diff(meta: Conversation): boolean {
    const known = this.lanes.get(meta.id)
    const lane: Lane = known ?? {
      journal: new Journal(),
      stream: new StreamFold(),
      seen: blankSeen(),
      meta,
      // Свежая вкладка без прошлого - журналу нечего брать с диска.
      seeded: meta.outcome === 'none' && !meta.title,
      echoed: new Set(),
      phonePrompts: [],
    }
    const result = diffConversation({
      wire: this.wireOf(meta.id),
      previous: lane.seen,
      meta,
      held: this.host.held(meta.id),
      decisions: this.decisions,
      now: this.clock(),
      quiet: !known,
    })

    for (const requestId of lane.seen.held.keys()) {
      if (!result.seen.held.has(requestId)) this.decisions.delete(requestId)
    }

    lane.seen = result.seen
    lane.meta = meta
    this.lanes.set(meta.id, lane)

    for (const json of result.journal) this.record(meta.id, lane, json)

    if (result.live.length > 0) this.output.deliver(meta.id, result.live)

    for (const push of result.pushes) this.output.push(meta.id, push.reason, push.target)

    return result.inventory || !known
  }

  private record(
    conversationId: string,
    lane: Lane,
    json: string,
    strand: ReturnType<typeof strandOf> = null,
  ) {
    const entry = lane.journal.append(json, this.clock(), strand)

    this.output.deliver(conversationId, [stamp(entry.json, entry.seq, entry.at)])
  }

  /**
   * Журнал разговора, поднятого из истории или пережившего перезапуск, начинается с его
   * транскрипта: иначе телефон открыл бы его пустым. Нумерация идёт дальше, а текущее
   * (идёт ход, ждёт разрешение) говорится заново поверх проигранного.
   */
  private seed(conversationId: string, lane: Lane): Promise<void> {
    if (lane.seeded === true) return Promise.resolve()
    if (lane.seeded !== false) return lane.seeded

    const wire = this.wireOf(conversationId)
    const seeding = openingPage(lane.meta)
      .catch((error: unknown) => {
        console.warn('[remote] транскрипт для телефона не прочитался:', error)

        return { lines: [], cursor: null }
      })
      .then((page) => {
        const now = this.clock()

        lane.journal.reset()

        for (const event of parsedLines(page.lines)) {
          lane.journal.append(agentMessage(wire, event, true), now)
        }

        lane.journal.append(replayFinished(wire, page.cursor), now)

        if (lane.seen.running) lane.journal.append(statusMessage(wire, true), now)

        for (const pending of lane.seen.held.values()) {
          if (pending.kind === 'permission')
            lane.journal.append(permissionMessage(wire, pending), now)
        }

        lane.seeded = true
      })

    lane.seeded = seeding

    return seeding
  }
}
