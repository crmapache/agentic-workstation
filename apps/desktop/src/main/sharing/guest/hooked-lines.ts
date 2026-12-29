import { randomUUID } from 'node:crypto'

import { isRecord } from '@shared/records'

import type { GuestHooks } from '../harness/guest-hooks'
import { asReminder } from '../harness/guest-hooks'
import { InOrder } from '../wire/in-order'
import type { LineEvents, LineTransport } from '../../process/line-transport'
import type { CliMessage } from '../../claude/cli/cli-messages'
import { lifecycleOf, isFinalState, isEmptyResult } from '../../claude/conversation/turn-command'

type Line = Record<string, unknown>

/** Хук, который не отпускает ход никогда, держал бы его вечно - за счёт хозяина. */
const REPEATS_MAX = 8

export type HookedPlace = {
  hooks: GuestHooks
  /** Имена скиллов и команд гостя: прочие «/» - команды самого Claude Code. */
  commands: ReadonlySet<string>
  isResumed: boolean
}

/**
 * Хуки гостя вокруг разговора (ADR 0309): SessionStart и UserPromptSubmit - перед сообщением, Stop - перед
 * концом хода. Ход, который хук Stop не отпустил, для ленты один: слова хука уходят новым сообщением,
 * а его номер ядру называется номером того, с которого ход начался.
 */
export class HookedLines implements LineTransport {
  private readonly incoming = new InOrder()
  private readonly outgoing = new InOrder()
  private show: (message: Line) => void = () => undefined
  /** О чём ещё не сказал SessionStart: старт процесса или `/clear`. */
  private fresh: 'startup' | 'resume' | 'clear' | null
  /** Сообщение, с которого начался идущий ход; хода нет - null. */
  private command: string | null = null
  /** Сообщение, которое CLI считает своим сейчас: после слов хука - уже другое. */
  private running: string | null = null
  /** Отметка «команда кончена», пришедшая раньше решения хука. */
  private ended: Line | null = null
  private repeats = 0
  /** Последнее сообщение хук запретил: названия вкладки по нему не просят. */
  private isRefused = false
  private stopping = new AbortController()

  constructor(
    private readonly inner: LineTransport,
    private readonly place: HookedPlace,
  ) {
    this.fresh = place.isResumed ? 'resume' : 'startup'
  }

  listen(events: LineEvents): void {
    this.show = (message) => events.onLine(JSON.stringify(message))
    this.inner.listen({
      onLine: (line) => {
        const message = JSON.parse(line) as Line

        this.incoming.next(() => this.arrived(message))
      },
      onExit: (code, stderrTail) => {
        this.stopping.abort()
        this.incoming.next(() => events.onExit(code, stderrTail))
      },
    })
  }

  get isAlive(): boolean {
    return this.inner.isAlive
  }

  get isStopping(): boolean {
    return this.inner.isStopping
  }

  get stderr(): string {
    return this.inner.stderr
  }

  write(text: string): void {
    const message = JSON.parse(text) as Line

    if (message['type'] === 'user') return this.outgoing.next(() => this.said(message))

    const request = isRecord(message['request']) ? message['request'] : {}

    // Стоп человека хуков не ждёт - и их самих тоже останавливает.
    if (request['subtype'] === 'interrupt') this.stopping.abort()

    this.outgoing.next(() => {
      if (request['subtype'] !== 'generate_session_title' || !this.isRefused) {
        return this.inner.write(text)
      }

      this.show(refusedRequest(message['request_id']))
    })
  }

  stop(): Promise<void> {
    this.stopping.abort()

    return this.inner.stop()
  }

  kill(): void {
    this.stopping.abort()
    this.inner.kill()
  }

  /** Сообщение человека через его хуки: их слова едут вместе с ним. */
  private said(message: Line): Promise<void> | void {
    const { hooks } = this.place
    const isSteering = this.command !== null

    if (!isSteering) this.stopping = new AbortController()

    const isHooked =
      hooks.has('UserPromptSubmit') || (this.fresh !== null && hooks.has('SessionStart'))

    // Команда самого Claude Code (`/compact`) - не слова модели: добавлять к ней нечего.
    if (!isHooked || this.isOwnCommand(message)) return this.pass(message, isSteering)

    return this.hooked(message, isSteering)
  }

  private async hooked(message: Line, isSteering: boolean): Promise<void> {
    const { hooks } = this.place
    const { signal } = this.stopping
    const start = this.fresh ? await hooks.onStart(this.fresh, signal) : null
    const verdict = await hooks.onPrompt(wordsOf(message), signal)

    this.fresh = null
    this.isRefused = verdict.refusal !== null

    if (verdict.refusal === null) {
      return this.pass(
        withContext(message, [
          ...(start?.context ? [asReminder('SessionStart', start.context)] : []),
          ...(verdict.context ? [asReminder('UserPromptSubmit', verdict.context)] : []),
        ]),
        isSteering,
      )
    }

    // Уточнение посреди хода: сам ход идёт дальше, человеку - только слова хука.
    this.show(
      isSteering
        ? { type: 'system', subtype: NOTICE, text: verdict.refusal }
        : failedTurn(message['session_id'], verdict.refusal),
    )
  }

  private pass(message: Line, isSteering: boolean) {
    if (!isSteering) {
      this.command = typeof message['uuid'] === 'string' ? message['uuid'] : ''
      this.running = this.command
      this.ended = null
    }

    this.inner.write(`${JSON.stringify(message)}\n`)
  }

  private isOwnCommand(message: Line): boolean {
    const name = /^\/([\w:-]+)/.exec(wordsOf(message))?.[1]

    return name !== undefined && !this.place.commands.has(name.replaceAll(':', '-'))
  }

  private arrived(message: Line): Promise<void> | void {
    if (message['type'] === 'conversation_reset') this.fresh = 'clear'

    const lifecycle = lifecycleOf(message as CliMessage)

    if (lifecycle) return this.marked(message, lifecycle)
    if (message['type'] !== 'result' || isEmptyResult(message as CliMessage)) {
      return this.show(message)
    }

    const isDone = message['is_error'] !== true && Number(message['num_turns']) > 0

    if (!isDone || !this.place.hooks.has('Stop')) return this.finish(message)

    return this.decide(message)
  }

  /** Отметки CLI о сообщении: конец команды до решения хука ход не кончает. */
  private marked(message: Line, { uuid, state }: { uuid: string; state: string }) {
    if (uuid !== this.running || this.command === null) {
      // Конец сообщения, после которого ход продолжил хук: для ядра ход ещё идёт.
      if (this.command !== null && uuid === this.command && isFinalState(state)) return

      return this.show(message)
    }

    const known = { ...message, command_uuid: this.command }

    if (isFinalState(state) && this.place.hooks.has('Stop')) this.ended = known
    else this.show(known)
  }

  /** Конец хода - после хука Stop: «ещё не всё» продолжает ход, и ленте он ещё не кончен. */
  private async decide(message: Line): Promise<void> {
    const { signal } = this.stopping
    const said = typeof message['result'] === 'string' ? message['result'] : ''
    const { refusal } = await this.place.hooks.onStop(this.repeats > 0, said, signal)

    if (refusal === null || signal.aborted || this.repeats >= REPEATS_MAX || !this.inner.isAlive) {
      return this.finish(message)
    }

    const uuid = randomUUID()

    this.repeats += 1
    this.running = uuid
    this.ended = null
    this.inner.write(
      `${JSON.stringify(userMessage(uuid, message['session_id'], `Stop hook feedback:\n${refusal}`))}\n`,
    )
  }

  private finish(message: Line) {
    const { command, running, ended } = this
    const isContinued = command !== null && running !== command

    this.command = null
    this.running = null
    this.ended = null
    this.repeats = 0
    this.show(
      isContinued && message['user_message_uuid'] !== undefined
        ? { ...message, user_message_uuid: command }
        : message,
    )
    if (ended) this.show(ended)
  }
}

/** Строка, которую лента покажет заметкой, не кончая хода (claude/feed/service-rows.ts). */
export const NOTICE = 'aw_notice'

/** Слова сообщения - хуку: картинок он не получает и у себя. */
const wordsOf = (message: Line): string => {
  const { content } = isRecord(message['message']) ? message['message'] : {}

  if (typeof content === 'string') return content

  return (Array.isArray(content) ? content : [])
    .flatMap((block: unknown) =>
      isRecord(block) && typeof block['text'] === 'string' ? [block['text']] : [],
    )
    .join('\n')
}

const withContext = (message: Line, notes: readonly string[]): Line => {
  if (notes.length === 0) return message

  const body = isRecord(message['message']) ? message['message'] : {}
  const { content } = body
  const blocks: unknown[] = Array.isArray(content) ? content : [{ type: 'text', text: content }]

  // Скилл командой «/» Claude Code узнаёт, только когда слова - один блок: слова хука встают следом
  // за командой, как её аргументы.
  if (wordsOf(message).startsWith('/')) {
    const text = [wordsOf(message), ...notes].join('\n\n')
    const pictures = blocks.filter((block) => isRecord(block) && block['type'] !== 'text')

    return { ...message, message: { ...body, content: [{ type: 'text', text }, ...pictures] } }
  }

  return {
    ...message,
    message: { ...body, content: [...blocks, ...notes.map((text) => ({ type: 'text', text }))] },
  }
}

const userMessage = (uuid: string, sessionId: unknown, text: string): Line => ({
  type: 'user',
  message: { role: 'user', content: [{ type: 'text', text }] },
  uuid,
  session_id: sessionId,
  parent_tool_use_id: null,
})

const failedTurn = (sessionId: unknown, text: string): Line => ({
  type: 'result',
  subtype: 'success',
  is_error: true,
  result: text,
  session_id: sessionId,
  num_turns: 0,
  duration_ms: 0,
})

const refusedRequest = (requestId: unknown): Line => ({
  type: 'control_response',
  response: {
    subtype: 'error',
    request_id: requestId,
    error: 'The message was blocked by a hook.',
  },
})
