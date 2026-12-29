import { isRecord } from '@shared/records'

import type { Check, Verdict, LineFence } from './fence'
import { flag, pick, text, oneOf, FenceError } from './fence'
import { GUEST_PLUGIN } from './guest-plugin'
import { withoutCommands, withoutMentions } from './plain-text'

const MODES = oneOf(
  'default',
  'manual',
  'acceptEdits',
  'plan',
  'auto',
  'bypassPermissions',
  'dontAsk',
)

const NONE: Readonly<Record<string, Check>> = {}

/** Прошлые вопросы сбоку: только слова. */
const isAsideHistory: Check = (value) =>
  Array.isArray(value) &&
  value.length <= 20 &&
  value.every(
    (one) =>
      isRecord(one) &&
      Object.values(one).every((said) => typeof said === 'string' && said.length <= 200_000),
  )

/**
 * Управляющие запросы, открытые гостю, и их поля. Чего здесь нет, то меняло бы сам процесс: серверы
 * MCP, хуки, настройки, плагины, файлы на диске хозяина.
 */
const CONTROLS: Readonly<Record<string, Readonly<Record<string, Check>>>> = {
  // hooks, sdkMcpServers, agents и systemPrompt рукопожатия - мимо: их ставит хозяин.
  initialize: NONE,
  interrupt: NONE,
  get_context_usage: NONE,
  get_usage: NONE,
  list_models: NONE,
  set_model: { model: text(200) },
  set_permission_mode: { mode: MODES },
  stop_task: { task_id: text(200) },
  mcp_reconnect: { serverName: text(100) },
  generate_session_title: { description: text(20_000) },
  side_question: { question: text(20_000), history: isAsideHistory },
  // Режется только разговор: копии файлов для отката стоят не у хозяина.
  rewind_conversation: {
    target_message_uuid: text(100),
    last_seen_user_message_uuid: text(100),
    interrupt_if_running: flag,
  },
}

const picture = (block: Record<string, unknown>): object | null => {
  const source = isRecord(block['source']) ? block['source'] : {}
  const { type, media_type: mediaType, data } = source

  return type === 'base64' && typeof mediaType === 'string' && typeof data === 'string'
    ? { type: 'image', source: { type, media_type: mediaType, data } }
    : null
}

/**
 * Команды, открытые гостю: сжать, очистить, показать расход - и его собственные из плагина. Прочие
 * правят настройки и состав процесса у хозяина.
 */
const COMMANDS = new RegExp(`^/(compact|clear|context|usage|cost|${GUEST_PLUGIN}:[\\w-]+)(\\s|$)`)

const plain = (value: string): string => withoutMentions(withoutCommands(value, COMMANDS))

/** Блок сообщения: слова и картинка внутри строки. Файл по пути или адресу CLI читал бы у хозяина. */
const block = (value: unknown): object => {
  if (isRecord(value) && value['type'] === 'text' && typeof value['text'] === 'string') {
    return { type: 'text', text: plain(value['text']) }
  }

  const image = isRecord(value) && value['type'] === 'image' ? picture(value) : null

  if (!image) throw new FenceError('Not allowed on a shared account: this kind of input')

  return image
}

const userMessage = (message: Record<string, unknown>): object => {
  const body = isRecord(message['message']) ? message['message'] : {}
  const { content } = body

  if (typeof content !== 'string' && !Array.isArray(content)) {
    throw new FenceError('A message needs content')
  }

  return {
    type: 'user',
    message: {
      role: 'user',
      content: typeof content === 'string' ? plain(content) : content.map(block),
    },
    parent_tool_use_id: null,
    ...pick(message, {
      uuid: text(100),
      session_id: text(100),
      priority: oneOf('now', 'next', 'later'),
    }),
  }
}

/**
 * Ответ на вопрос разрешения. updatedPermissions - мимо: правило «всегда» CLI записал бы в файлы
 * хозяина, а решает о следующем вызове всё равно гость.
 */
const permission = (message: Record<string, unknown>): object => {
  const outer = isRecord(message['response']) ? message['response'] : {}
  const inner = isRecord(outer['response']) ? outer['response'] : {}

  return {
    type: 'control_response',
    response: {
      subtype: 'success',
      ...pick(outer, { request_id: text(100) }),
      response: {
        ...pick(inner, { behavior: oneOf('allow', 'deny'), message: text(100_000) }),
        ...(isRecord(inner['updatedInput']) && { updatedInput: inner['updatedInput'] }),
        ...(inner['interrupt'] === true && { interrupt: true }),
      },
    },
  }
}

/** Вопросы модели мимо хода: и они стоят токенов, потолок закрывает и их. */
const ASIDES: readonly unknown[] = ['side_question', 'generate_session_title']

const isAside = (request: unknown): boolean =>
  isRecord(request) && ASIDES.includes(request['subtype'])

const refused = (requestId: unknown, error: string): object => ({
  type: 'control_response',
  response: { subtype: 'error', request_id: requestId, error },
})

const EFFORTS = oneOf('minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultracode')

/** Настройки, которые гость меняет на ходу: быстрый режим и усилие. */
const flagSettings = (request: Record<string, unknown>): Record<string, unknown> | null => {
  const settings = isRecord(request['settings']) ? request['settings'] : {}

  const { fastMode, effortLevel } = settings
  const kept = {
    ...(typeof fastMode === 'boolean' && { fastMode }),
    ...((effortLevel === null || EFFORTS(effortLevel)) && { effortLevel }),
  }

  return Object.keys(kept).length > 0 ? { subtype: 'apply_flag_settings', settings: kept } : null
}

const FILES_STAY =
  'Files are not rolled back in a chat on a shared account. Use the local history of the file.'

const control = (message: Record<string, unknown>): Verdict => {
  const request = isRecord(message['request']) ? message['request'] : {}
  const { subtype } = request
  const requestId = message['request_id']

  if (typeof requestId !== 'string' || requestId.length > 100) return { drop: true }

  const pass = (body: object): Verdict => ({
    pass: { type: 'control_request', request_id: requestId, request: body },
  })

  if (subtype === 'apply_flag_settings') {
    const settings = flagSettings(request)

    if (settings) return pass(settings)
  }

  const checks =
    typeof subtype === 'string' && Object.hasOwn(CONTROLS, subtype) ? CONTROLS[subtype] : undefined

  if (subtype === 'rewind_files') return { reply: refused(requestId, FILES_STAY) }
  if (!checks) return { reply: refused(requestId, 'Not allowed on a shared account.') }

  try {
    // Имя вкладки хранит IDE гостя, а не профиль у хозяина.
    return pass({
      subtype,
      ...pick(request, checks),
      ...(subtype === 'generate_session_title' && { persist: false }),
    })
  } catch (error) {
    if (error instanceof FenceError) return { reply: refused(requestId, error.message) }

    throw error
  }
}

export type ClaudeFencePlace = {
  /**
   * Пути хозяина - путями гостя: пустую папку процесса модель видит и называет в вызовах, а где у
   * хозяина профиль, гостю знать незачем.
   */
  translate: (text: string) => string
}

/** Чей вход и где лежит профиль - дело хозяина. */
const PRIVATE_FIELDS: readonly string[] = [
  'account',
  'memory_paths',
  'plugins',
  'pid',
  'messaging_socket_path',
]

const withoutPrivate = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(withoutPrivate)
  if (!isRecord(value)) return value

  return Object.fromEntries(
    Object.entries(value)
      .filter(([name]) => !PRIVATE_FIELDS.includes(name))
      .map(([name, inner]) => [name, withoutPrivate(inner)]),
  )
}

/** Строки, где ищутся поля хозяина: в словах модели таких полей нет, и трогать их нельзя. */
const TOUCHED: readonly unknown[] = ['system', 'control_response', 'auth_status']

/**
 * Забор Claude Code у хозяина (ADR 0309): гость шлёт только сообщения, ответы на вопросы и
 * управляющие запросы из списка. Аргументы, профиль, серверы и харнес процесса собирает хозяин.
 */
export const claudeFence = ({ translate }: ClaudeFencePlace): LineFence => {
  let working = false

  return {
    // Слова посреди хода - уточнение: отказ закрыл бы ход в ленте, а процесс работал бы дальше.
    startsTurn: ({ type, request }) =>
      (type === 'user' && !working) || (type === 'control_request' && isAside(request)),
    // Отказ до хода - готовым итогом хода с ошибкой: лента покажет его строкой.
    refuse: (message, error) =>
      message['type'] === 'control_request'
        ? refused(message['request_id'], error)
        : {
            type: 'result',
            subtype: 'success',
            is_error: true,
            result: error,
            session_id: message['session_id'] ?? '',
            num_turns: 0,
            duration_ms: 0,
          },
    fromGuest: (message) => {
      if (message['type'] === 'control_request') return control(message)

      if (message['type'] === 'control_cancel_request') {
        return {
          pass: { type: 'control_cancel_request', ...pick(message, { request_id: text(100) }) },
        }
      }

      try {
        if (message['type'] === 'user') {
          const pass = userMessage(message)

          working = true

          return { pass }
        }
        if (message['type'] === 'control_response') return { pass: permission(message) }
      } catch (error) {
        if (!(error instanceof FenceError)) throw error

        console.warn('[sharing] строка гостя не прошла:', error.message)
      }

      return { drop: true }
    },
    fromAgent: (message) => {
      if (message['type'] === 'result') working = false

      const shown = TOUCHED.includes(message['type']) ? withoutPrivate(message) : message

      return JSON.parse(translate(JSON.stringify(shown))) as object
    },
  }
}
