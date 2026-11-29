import { randomUUID } from 'node:crypto'

import type { PermissionMode, RequestResponse } from '@shared/conversation'
import { isSlashCommand } from '@shared/slash-catalog'

import type { AcpFollowFrom } from '../acp-follow'
import { holdAcpSession, releaseAcpSession } from '../client/acp-held-sessions'
import type { AcpProcess } from '../client/acp-process'
import { errorTextOf, isAuthError } from '../client/acp-process'
import { ACP_PROMPT_TIMEOUT_MS, ACP_SESSION_TIMEOUT_MS } from '../client/acp.constants'
import { hiddenFailure } from '../feed/acp-failures'
import type {
  AcpMcpServer,
  AcpContentBlock,
  AcpPromptResult,
  AcpSessionSetup,
  AcpInitializeResult,
} from '../protocol/acp-types'
import type { HeldRequest, AgentSession } from '../../agents/conversation/agent-parts'
import type { ConversationRuntime } from '../../agents/conversation/conversation-runtime'
import { draftTitle } from '../../agents/conversation/conversation.utils'
import { editorNote } from '../../agents/conversation/editor-note'
import type { Outgoing } from '../../agents/conversation/outbox'
import { voiceNote } from '../../agents/conversation/voice-note'
import { awaitsBackground } from '../../agents/feed/background-work'
import { takeReleasedFrame } from '../../agents/history/released-runs'
import { rankOf } from '../../agents/tabs/tab-names'
import { acpOf } from './acp-conversation'
import { applySettings } from './acp-options'
import { AcpOwnTurns } from './acp-own-turns'
import type { AcpHeld } from './acp-requests'
import { replyOf, isAcpHeld, dismissedReply } from './acp-requests'
import { routeUpdate, routeRequest } from './acp-router'
import { askAcpTitle } from './acp-title'

let epochs = 0

/**
 * Живая сессия разговора у агента ACP (ADR 0092): процесс агента и сессия в нём. Сообщение -
 * `session/prompt`, ход кончается его ответом; Stop - `session/cancel`; вопросы - ответы на
 * запросы агента. Сообщение посреди хода ждёт его конца внутри сессии (у `agy` второй промпт
 * вытесняет первый) и уходит следующим ходом. Модель, усилие и режим - перед ходом, если
 * поменялись.
 */
export class AcpSession implements AgentSession {
  readonly epoch = (epochs += 1)
  sessionId = ''
  init: AcpInitializeResult | null = null
  /** Последний ответ агента о настройках сессии: модели, размышление, режимы. */
  setup: AcpSessionSetup = {}
  /** Режим, с которым поднят процесс: по нему видно, нужен ли новый процесс для нового режима. */
  launchedMode: PermissionMode = 'default'
  /**
   * Слова посреди хода ACP не принимает (у `agy` второй промпт вытесняет первый, Kimi 2.7 его
   * отклоняет: «another turn is already in progress»): сообщение, написанное во время хода, ждёт
   * в очереди разговора и уходит само после хода, а «отправить сейчас» останавливает ход. Окно
   * знает это по `PanelCapabilities.steering`.
   */
  readonly steers = false
  /** Свои ходы агента мимо ACP и его фоновые задачи (ADR 0137); null - агент так не умеет. */
  own: AcpOwnTurns | null = null
  /** Какой разговор агента процесс держит своим (acp-held-sessions.ts); пусто - никакой. */
  private holding = ''

  constructor(
    readonly runtime: ConversationRuntime,
    readonly process: AcpProcess,
    private readonly servers: AcpMcpServer[],
  ) {}

  get isAlive(): boolean {
    return this.process.isAlive
  }

  get isStopping(): boolean {
    return this.process.isStopping
  }

  /** Своя ли ещё сессия у разговора: заменённая события в разговор не несёт. */
  get isCurrent(): boolean {
    return this.runtime.session === this
  }

  /**
   * Сессия разговора: продолжить прошлую (`session/resume` без повтора истории - ленту уже
   * повторил каталог) или начать новую в папке проекта; id новой - разговору.
   */
  async begin(): Promise<void> {
    const { meta } = this.runtime
    const { host } = acpOf(this.runtime)
    const init = await this.process.initialized
    const sessions = init.agentCapabilities?.sessionCapabilities ?? {}
    const extra = host.agent.instructions?.(host.instructions(meta.projectPath)) ?? {}
    const base = { cwd: meta.projectPath, mcpServers: this.servers, ...extra }

    this.init = init

    if (meta.sessionId && sessions.resume) {
      // Разговор - свой ещё до ответа агента: каталог не должен повторять его в эту секунду.
      this.hold(meta.sessionId)
      // Журнал - с конца до продолжения: при подъёме агент сам дописывает отчёты о задачах,
      // погибших с прошлым процессом, и они должны встать в ленту.
      await this.follow(meta.sessionId, 'end')

      const resumed = await this.process
        .request('session/resume', { ...base, sessionId: meta.sessionId }, ACP_SESSION_TIMEOUT_MS)
        .catch((error: unknown) => {
          if (isAuthError(error)) throw error

          // Агент не продолжил разговор (занят другим процессом, разговора нет): новый, и об этом
          // строка в ленте - история на экране есть, а модель её не помнит.
          const { feed } = acpOf(this.runtime)

          feed.builder.addNotice(
            'cli-error',
            `Could not continue the previous conversation (${error instanceof Error ? error.message : String(error)}). This is a new one.`,
          )
          feed.schedule()

          return null
        })

      if (resumed) {
        this.sessionId = meta.sessionId
        this.noteSetup(resumed)
      }
    }

    if (!this.sessionId) {
      const created = (await this.process.request(
        'session/new',
        base,
        ACP_SESSION_TIMEOUT_MS,
      )) as AcpSessionSetup

      if (!created.sessionId) throw new Error(`${host.agent.tag}: сессия без id`)

      this.hold(created.sessionId)
      this.sessionId = created.sessionId
      this.runtime.update({ sessionId: created.sessionId })
      await this.follow(created.sessionId, 'start')
      void host.agent.notePlace?.(created.sessionId, meta.projectPath)
      this.noteSetup(created)
    }

    await applySettings(this)
  }

  /** Ответ агента о сессии: меню панели, режим, о себе (`_meta`). */
  noteSetup(setup: AcpSessionSetup): void {
    const { host } = acpOf(this.runtime)

    this.setup = { ...this.setup, ...setup }
    host.onSetup(setup)
  }

  send(message: Outgoing, steering: boolean): void {
    const { runtime } = this
    const { feed } = acpOf(runtime)
    const id = randomUUID()
    const { text } = message

    // Догадка по первому сообщению - только поверх заглушки: имя от агента и человека не перебивает.
    if (rankOf(runtime.meta.titleSource) < rankOf('heuristic') && text && !message.auto) {
      runtime.update({ title: draftTitle(text), titleSource: 'heuristic' })
    }
    // Агент, который не называет разговор сам, называет его по просьбе (Kimi).
    if (text && !message.auto) askAcpTitle(runtime, text)

    if (message.images.length > 0) {
      feed.images.set(
        id,
        message.images.map((image) => `data:${image.mediaType};base64,${image.data}`),
      )
    }

    feed.builder.addUserMessage(id, text, message.images, steering, {
      draft: message.draft ?? undefined,
      editor: (isSlashCommand(text) ? null : message.editor) ?? undefined,
      auto: message.auto,
      voice: !isSlashCommand(text) && message.voice ? { lang: message.voice.lang } : undefined,
    })
    feed.schedule()

    void this.prompt(message)
  }

  /**
   * Человек ответил в чат, пока ход стоял на вопросе: вопросу отказ, а сообщение ждёт в очереди
   * разговора конца хода - посреди хода ACP слов не принимает.
   */
  answerInChat(held: HeldRequest, message: Outgoing): void {
    this.dismiss(held)
    void this.runtime.enqueue(message)
  }

  answer(held: HeldRequest, response: RequestResponse): void {
    if (!isAcpHeld(held)) return

    const reply = replyOf(held, response)

    if (held.source === 'permission' && response.kind === 'permission') {
      if (response.decision.behavior === 'deny') this.denied(held)
    }

    held.reply(reply)

    if (held.source !== 'plan' || response.kind !== 'plan') return

    if (response.approved) {
      // Агент вышел из плана сам и об этом не сообщает (Kimi): режим вкладки - рабочий, как у
      // Claude и Codex после одобрения; следующий ход поставит его агенту.
      const { modes } = acpOf(this.runtime).host.agent
      const accept = response.acceptEdits && modes.includes('acceptEdits')

      this.runtime.update({ permissionMode: accept ? 'acceptEdits' : 'default' })

      return
    }

    // Доработать план - замечание человека ждёт конца хода в очереди разговора.
    const feedback = response.feedback.trim()

    if (feedback) void this.runtime.enqueue({ text: feedback, images: [] })
  }

  /** Снятый вопрос: разрешению и плану - отказ без выбора, форме - отмена. */
  dismiss(held: HeldRequest): void {
    if (!isAcpHeld(held)) return

    if (held.source === 'permission') this.denied(held)
    held.reply(dismissedReply(held))
  }

  /**
   * Stop: `session/cancel`; ход кончится ответом агента с `cancelled`. Свой ход агента (ADR 0137)
   * `session/cancel` не снимает - процесс перезапускается, следующее сообщение продолжит разговор.
   */
  interrupt(): Promise<void> {
    if (this.own?.busy) {
      void this.process.stop()

      return Promise.resolve()
    }

    this.process.notify('session/cancel', { sessionId: this.sessionId })

    return Promise.resolve()
  }

  stop(): Promise<void> {
    this.own?.dispose()

    return this.process.stop()
  }

  kill(): void {
    this.own?.dispose()
    this.process.kill()
  }

  /** Уведомление агента: обновление своей сессии - в ленту и разговор. */
  handleNotification(method: string, params: unknown): void {
    if (!this.isCurrent || method !== 'session/update') return

    routeUpdate(this, params)
  }

  /** Запрос агента: вопрос человеку или отказ, если клиент так не умеет. */
  handleRequest(method: string, params: unknown): Promise<unknown> {
    return routeRequest(this, method, params)
  }

  /** Процесс вышел: разговор агента больше не его; посреди хода - обрыв строкой, иначе тихо. */
  handleExit(code: number | null, stderrTail: string): void {
    this.own?.dispose()
    this.hold('')

    if (!this.isCurrent) return

    const { runtime } = this
    const detail = exitDetail(stderrTail, code)
    const stopped = runtime.meta.stopRequestedAt !== null

    runtime.sessionEnded(
      this,
      runtime.turnActive ? { code: stopped ? 'interrupted' : 'process-exited', detail } : null,
    )
  }

  /**
   * Ход: блоки сообщения, настройки сессии, `session/prompt`; конец - ответом агента. Свои ходы
   * агента, начатые за это время, встают в ленту после конца этого (ADR 0137).
   */
  private async prompt(message: Outgoing): Promise<void> {
    const { runtime } = this
    const kit = acpOf(runtime)

    kit.feed.builder.turnStarted()

    try {
      await applySettings(this)

      const sentAt = Date.now()

      this.own?.follower.prompting()

      const result = (await this.process.request(
        'session/prompt',
        { sessionId: this.sessionId, prompt: this.blocksOf(message) },
        ACP_PROMPT_TIMEOUT_MS,
      )) as AcpPromptResult

      if (await this.queuedBehindOwn(message)) return this.own?.queuedPerson()

      const failure = await hiddenFailure(kit.host.agent, result.stopReason, this.sessionId, sentAt)

      if (!this.isCurrent) return

      this.turnEnded(result.stopReason, failure)
    } catch (error) {
      await this.own?.follower.prompted()

      if (!this.isCurrent || !this.process.isAlive) return

      // Вход истёк посреди разговора: строка «войдите» с кнопкой входа, ход - с ошибкой, очередь
      // ждёт входа, а не уходит сообщение за сообщением в тот же отказ.
      if (isAuthError(error)) {
        kit.host.onSignedOut()
        kit.feed.builder.addNotice('not-logged-in', error instanceof Error ? error.message : '')
        this.turnEnded('end_turn', '')

        return
      }

      this.turnEnded('end_turn', errorTextOf(error))
    } finally {
      this.own?.follower.release()
    }
  }

  /**
   * Агент ответил «готово» сразу, не начав ход: он занят своим ходом, и сообщение встало к нему в
   * очередь (Kimi 2.7). Ход вкладки тогда не кончается - его закроет ход, который ответит на
   * сообщение. Команда «/» хода не начинает и в очередь не встаёт.
   */
  private async queuedBehindOwn(message: Outgoing): Promise<boolean> {
    const queued = (await this.own?.follower.prompted()) ?? false

    return queued && !isSlashCommand(message.text)
  }

  /** Слежение за ходами агента мимо ACP (ADR 0137), если драйвер его умеет. */
  private async follow(sessionId: string, from: AcpFollowFrom): Promise<void> {
    const { agent } = acpOf(this.runtime).host

    this.own?.follower.stop()
    this.own = null

    if (!agent.follow) return

    const own: { turns: AcpOwnTurns | null } = { turns: null }
    const follower = agent.follow(sessionId, from, (event) => own.turns?.handle(event))

    own.turns = new AcpOwnTurns(this, follower)
    this.own = own.turns
    await follower.ready
  }

  /** Текст с рамкой снятого прогона, выводом команд `!` и заметкой о редакторе; картинки. */
  private blocksOf(message: Outgoing): AcpContentBlock[] {
    const { shells } = acpOf(this.runtime)
    const command = isSlashCommand(message.text)
    const shell = command ? '' : shells.takeContext()
    const frame = command ? '' : takeReleasedFrame(this.sessionId)
    const editor = command ? null : (message.editor ?? null)
    const voice = command ? null : (message.voice ?? null)
    const text = [
      frame,
      shell,
      message.text,
      voice ? voiceNote(voice) : '',
      editor ? editorNote(editor) : '',
    ]
      .filter(Boolean)
      .join('\n\n')

    return [
      { type: 'text', text },
      ...message.images.map((image): AcpContentBlock => ({
        type: 'image',
        data: image.data,
        mimeType: image.mediaType,
      })),
    ]
  }

  /** Держать разговор агента своим (пусто - отпустить прежний): один разговор на процесс. */
  private hold(sessionId: string): void {
    if (this.holding === sessionId) return
    if (this.holding) releaseAcpSession(this.holding)

    this.holding = sessionId
    if (sessionId) holdAcpSession(sessionId)
  }

  /** Ход клиента кончился ответом агента: строка хода в ленте, потом вкладка. */
  private turnEnded(stopReason: string, error: string | null): void {
    acpOf(this.runtime).feed.builder.turnCompleted({ stopReason, error: error ?? '' })
    this.settle(stopReason, error)
  }

  /**
   * Ход вкладки кончился (ход клиента или свой ход агента): свободная вкладка, исход, зов; потом
   * очередь и сон, как у всех. error - текст сбоя (пусто - сбой уже объяснён строкой ленты), null -
   * ход кончился сам. worked false - ход агента без работы (отчёт задачи без ответа) не зовёт; идут
   * фоновые задачи агента - «готово» тоже не звучит: их конец разбудит агента.
   */
  settle(stopReason: string, error: string | null, worked = true): void {
    const { runtime } = this
    const { feed, host } = acpOf(runtime)
    const interrupted = stopReason === 'cancelled' || runtime.meta.stopRequestedAt !== null
    const isError = error !== null

    runtime.settleTurn({ interrupted, isError, usage: runtime.meta.usage })

    if (!interrupted && worked && (isError || !awaitsBackground(feed.builder))) {
      host.onCall(runtime.meta.id, isError ? 'error' : 'turnDone')
    }
    runtime.afterTurn(!interrupted && !isError)
  }

  /** Вызов, которому человек отказал, - отказом в ленте, а не ошибкой. */
  private denied(held: AcpHeld): void {
    const { feed } = acpOf(this.runtime)

    if (!held.pending.toolUseId) return

    feed.builder.toolDenied(held.pending.toolUseId)
    feed.schedule()
  }
}

/**
 * Причина падения агента строкой ленты: последняя осмысленная строка stderr (у Kimi там бывают
 * многострочные дампы - «}» не причина), иначе код выхода.
 */
const exitDetail = (stderrTail: string, code: number | null): string =>
  stderrTail
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => /[A-Za-z0-9]/.test(line) && !/^[\]})]+,?$/.test(line))
    .at(-1) ?? (code === null ? '' : String(code))
