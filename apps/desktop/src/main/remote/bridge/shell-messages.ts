import type { QueuedMessage, PendingRequest } from '@shared/claude'
import type { CarryOnPlan, CarryOnReason } from '@shared/claude-panel'

/**
 * Сообщения протокола панели amazing-claude-code (ShellMessage в его `protocol.ts`) -
 * то, что телефонный клиент гонит через тот же редьюсер ленты, что и панель. IDE их
 * строит сама из своих разговоров; поля и имена - как там, иначе телефон их не прочтёт.
 * Все - JSON-строки с `type` первым полем: так их узнаёт белый список и штамп журнала.
 */

const json = (type: string, fields: Record<string, unknown>): string =>
  JSON.stringify({ type, ...fields })

/** Событие CLI как есть; replay - строка прошлого разговора, прочитанная с диска. */
export const agentMessage = (sessionId: string, event: unknown, replay = false): string =>
  json('agent', { sessionId, ...(replay && { replay: true }), event })

/** Кусок сообщения человека для карточки: текст, как его рисует редьюсер (UserToken). */
export type EchoInput = {
  uuid: string
  text: string
  steering: boolean
  /** Куски и цитаты, с которыми сообщение пришло с телефона, - эхом обратно как есть. */
  tokens?: unknown
  quotes?: string[]
  /** id сообщения телефона: по эху телефон узнаёт своё и перестаёт его держать. */
  id?: string
  /** Сказала панель сама (продолжение работы): телефон ставит PANEL вместо YOU. */
  auto?: CarryOnReason | undefined
}

export const promptEcho = (sessionId: string, echo: EchoInput): string =>
  json('promptEcho', {
    sessionId,
    ...(echo.id && { id: echo.id }),
    uuid: echo.uuid,
    tokens: echo.tokens ?? (echo.text ? [{ kind: 'text', value: echo.text }] : []),
    quotes: echo.quotes ?? [],
    ...(echo.steering && { steering: true }),
    ...(echo.auto && { auto: echo.auto }),
  })

/**
 * Разговор обрезан до сообщения uuid. fromSeq - номер, с которого начался убранный кусок
 * журнала: телефон, держащий что-то с этого номера, держит только отрезанное.
 */
export const rewoundMessage = (sessionId: string, uuid: string, fromSeq: number): string =>
  json('rewound', { sessionId, uuid, fromSeq })

/** Попросили ли быстрый режим; работает ли он - CLI скажет сам в потоке. */
export const fastModeMessage = (sessionId: string, on: boolean): string =>
  json('fastMode', { sessionId, on })

/**
 * Когда панель сама продолжит разговор (лимит, смена аккаунта); без until - уже не
 * продолжит. Время - в until, а не at: at журнал ставит своё.
 */
export const carryOnWaitMessage = (sessionId: string, plan: CarryOnPlan | null): string =>
  json('carryOnWait', {
    sessionId,
    ...(plan && { until: plan.until }),
    ...(plan?.guess && { guess: true }),
  })

export const promptReceived = (sessionId: string, id: string): string =>
  json('promptReceived', { sessionId, id })

export const statusMessage = (sessionId: string, running: boolean): string =>
  json('status', { sessionId, state: running ? 'running' : 'idle' })

/** Короткое «что собирается сделать» - заголовок карточки, как PermissionPrompt.target. */
export const permissionTarget = (toolName: string, input: Record<string, unknown>): string => {
  const path = stringOf(input['file_path']) || stringOf(input['notebook_path'])

  if (path) return `wants to edit ${path.slice(path.lastIndexOf('/') + 1)}`
  if (toolName === 'Bash') return 'wants to run a command'
  if (toolName === 'WebFetch' || toolName === 'WebSearch') return 'wants to reach the network'

  return `wants to use ${toolName}`
}

/** Суть вызова: команда, адрес или путь. */
export const permissionCommand = (toolName: string, input: Record<string, unknown>): string =>
  stringOf(input['command']) || stringOf(input['url']) || stringOf(input['file_path']) || toolName

export const permissionMessage = (
  sessionId: string,
  pending: Extract<PendingRequest, { kind: 'permission' }>,
) =>
  json('permission', {
    id: pending.requestId,
    sessionId,
    toolName: pending.toolName,
    target: permissionTarget(pending.toolName, pending.input),
    command: permissionCommand(pending.toolName, pending.input),
    mode: pending.mode,
    ...(pending.reason && { reason: pending.reason }),
    ...(pending.alwaysKind === null && { rememberable: false }),
  })

export type PermissionOutcome = 'once' | 'always' | 'deny' | 'withdrawn'

export const permissionResolved = (sessionId: string, id: string, decision: PermissionOutcome) =>
  json('permissionResolved', { sessionId, id, decision })

export const planResolved = (sessionId: string, id: string, decision: string) =>
  json('planResolved', { sessionId, id, decision })

export const askResolved = (
  sessionId: string,
  id: string,
  outcome: 'answered' | 'dismissed' | 'withdrawn',
) => json('askResolved', { sessionId, id, outcome })

/** Очередь целиком: строке хватает текста и числа картинок, байты остаются в IDE. */
export const queueMessage = (sessionId: string, queue: readonly QueuedMessage[]): string =>
  json('queue', {
    sessionId,
    items: queue.map((item) => ({
      id: item.id,
      text: item.text.slice(0, 2000),
      images: item.imageCount,
    })),
  })

export const contextMessage = (sessionId: string, used: number, max: number): string =>
  json('context', { sessionId, used, max })

export const modelMessage = (sessionId: string, model: string): string =>
  json('model', { sessionId, model, applied: true })

export const effortMessage = (sessionId: string, effort: string): string =>
  json('effort', { sessionId, effort })

export const modeMessage = (sessionId: string, mode: string): string =>
  json('mode', { sessionId, mode, applied: true })

export const processExited = (sessionId: string, exitCode: number): string =>
  json('processExited', { sessionId, exitCode })

export const errorMessage = (sessionId: string, message: string): string =>
  json('error', { sessionId, message })

export const restoreStarted = (sessionId: string, from: number, truncated: boolean): string =>
  json('restoreStarted', { sessionId, from, ...(truncated && { truncated: true }) })

export const restoreFinished = (sessionId: string, upTo: number): string =>
  json('restoreFinished', { sessionId, upTo })

export const streamingText = (sessionId: string, text: string, thinking: string): string =>
  json('streamingText', { sessionId, text, thinking })

/** Проигрыш прошлого разговора кончился; cursor - uuid верхнего сообщения, если выше есть ещё. */
export const replayFinished = (sessionId: string, cursor: string | null): string =>
  json('replayFinished', { sessionId, ...(cursor && { cursor }) })

const stringOf = (value: unknown): string => (typeof value === 'string' ? value : '')
