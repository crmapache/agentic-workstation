import { isRecord } from '@shared/records'

import { ACP_PROTOCOL_VERSION, ACP_CLIENT_CAPABILITIES } from '../../acp/client/acp.constants'
import type { AcpMcpServer } from '../../acp/protocol/acp-types'
import type { Verdict, LineFence } from './fence'
import { pick, text, count, FenceError } from './fence'
import { withoutCommands, withoutMentions } from './plain-text'

export type AcpFencePlace = {
  /** Пустая папка хозяина под проект гостя. */
  dirFor: (guestDir: string) => string
  /** Папка ключа у хозяина: в ответах гость видит вместо неё «~». */
  root: string
  /** Серверы MCP процесса: только туннель к шлюзу гостя. */
  servers: AcpMcpServer[]
  /** Указания гостя полями сессии, у кого они так принимаются. */
  instructions: Record<string, unknown>
  /** Поля и папки словами гостя. */
  translate: (projects: ReadonlyMap<string, string>) => (text: string) => string
}

const ID = text(200)

const PAGE = { cursor: text(4096) }

/** Команды агента, которые остаются командами: прочие показывают или правят его у хозяина. */
const COMMANDS = /^\/(compact|usage|status|help)(\s|$)/

/** Блоки сообщения: слова и картинка внутри строки; ссылку на файл агент открывал бы у хозяина. */
const block = (value: unknown): object => {
  if (isRecord(value) && value['type'] === 'text' && typeof value['text'] === 'string') {
    return { type: 'text', text: withoutMentions(withoutCommands(value['text'], COMMANDS)) }
  }

  if (isRecord(value) && value['type'] === 'image') {
    const { data, mimeType } = value

    if (typeof data === 'string' && typeof mimeType === 'string') {
      return { type: 'image', data, mimeType }
    }
  }

  throw new FenceError('Not allowed on a shared account: this kind of input')
}

/** О чём агент спрашивает человека сам: выход из плана, поиск на стороне провайдера. */
const TALKS: readonly unknown[] = ['switch_mode', 'think', 'search']

const TALK_NAMES: readonly unknown[] = ['ExitPlanMode', 'WebSearch', 'TodoList', 'search_web']

/** Вопрос, который можно показать гостю. Всё прочее - просьба сделать что-то на компьютере хозяина. */
const isTalk = (call: Record<string, unknown>): boolean =>
  TALKS.includes(call['kind']) ||
  TALK_NAMES.includes(call['title']) ||
  TALK_NAMES.includes(call['name'])

/** Вызов инструмента гостя: у Kimi имя - `mcp__сервер__инструмент`, у Antigravity - `mcp_...`. */
const isGuestTool = (call: Record<string, unknown>): boolean =>
  [call['name'], call['title']].some((name) => typeof name === 'string' && /^mcp_/.test(name))

const reply = (id: unknown, result: object): object => ({ jsonrpc: '2.0', id, result })

const failure = (id: unknown, message: string): object => ({
  jsonrpc: '2.0',
  id,
  error: { code: -32_603, message },
})

/**
 * Забор агента ACP у хозяина (ADR 0309). Гостю открыты разговоры, сообщения и настройки сессии; папку,
 * серверы MCP и указания каждой сессии ставит хозяин. Просьбу агента сделать что-то своими
 * инструментами здесь, у хозяина, забор отклоняет сам: гостю такого вопроса не показывают.
 */
export const acpFence = (place: AcpFencePlace): LineFence => {
  const projects = new Map<string, string>()
  const sessionPlace = (params: unknown): object => {
    const { cwd } = pick(params, { cwd: text(4096) })

    if (typeof cwd !== 'string' || cwd === '') throw new FenceError('A project folder is needed')

    const dir = place.dirFor(cwd)

    projects.set(dir, cwd)

    return { cwd: dir, mcpServers: place.servers, ...place.instructions }
  }
  const session = (params: unknown): object => {
    const { sessionId } = pick(params, { sessionId: ID })

    if (typeof sessionId !== 'string') throw new FenceError('A session is needed')

    return { sessionId }
  }
  const allowed: Record<string, (params: unknown) => object> = {
    initialize: (params) => ({
      protocolVersion: ACP_PROTOCOL_VERSION,
      clientCapabilities: ACP_CLIENT_CAPABILITIES,
      clientInfo: pick(isRecord(params) ? params['clientInfo'] : null, {
        name: text(80),
        title: text(80),
        version: text(40),
      }),
    }),
    'session/new': sessionPlace,
    'session/load': (params) => ({ ...session(params), ...sessionPlace(params) }),
    'session/resume': (params) => ({ ...session(params), ...sessionPlace(params) }),
    'session/fork': (params) => ({ ...session(params), ...sessionPlace(params) }),
    'session/list': (params) => {
      const { cwd } = pick(params, { cwd: text(4096) })

      // Без папки список показал бы разговоры всех проектов гостя разом.
      if (typeof cwd !== 'string' || cwd === '') throw new FenceError('A project folder is needed')

      const dir = place.dirFor(cwd)

      projects.set(dir, cwd)

      return { cwd: dir, ...pick(params, PAGE) }
    },
    'session/close': session,
    'session/delete': session,
    'session/cancel': session,
    'session/set_mode': (params) => ({ ...session(params), ...pick(params, { modeId: ID }) }),
    'session/set_config_option': (params) => ({
      ...session(params),
      ...pick(params, {
        configId: ID,
        value: (value) => ID(value) || count(value) || typeof value === 'boolean',
      }),
    }),
    'session/prompt': (params) => {
      const prompt = isRecord(params) ? params['prompt'] : null

      if (!Array.isArray(prompt)) throw new FenceError('A message needs content')

      return { ...session(params), prompt: prompt.map(block) }
    },
  }

  const fromGuest = (message: Record<string, unknown>): Verdict => {
    const { id, method, params } = message

    // Ответ на вопрос агента: план, форма, разрешение на инструмент гостя.
    if (method === undefined) {
      if (typeof id !== 'number' && typeof id !== 'string') return { drop: true }
      if (isRecord(message['error'])) {
        return { pass: { jsonrpc: '2.0', id, error: message['error'] } }
      }

      return { pass: reply(id, isRecord(message['result']) ? message['result'] : {}) }
    }

    const make =
      typeof method === 'string' && Object.hasOwn(allowed, method) ? allowed[method] : null
    const isCall = typeof id === 'number' || typeof id === 'string'

    if (!make) {
      const name = typeof method === 'string' ? method.slice(0, 80) : ''

      return isCall
        ? { reply: failure(id, `Not allowed on a shared account: ${name}`) }
        : { drop: true }
    }

    try {
      return { pass: { jsonrpc: '2.0', ...(isCall && { id }), method, params: make(params) } }
    } catch (error) {
      if (!(error instanceof FenceError)) throw error

      return isCall ? { reply: failure(id, error.message) } : { drop: true }
    }
  }

  return {
    fromGuest,
    startsTurn: ({ method }) => method === 'session/prompt',
    refuse: ({ id }, message) => failure(id, message),
    answerAgent: ({ id, method, params }) => {
      if (method !== 'session/request_permission' || !isRecord(params)) return null

      const call = isRecord(params['toolCall']) ? params['toolCall'] : {}

      return !isGuestTool(call) && !isTalk(call)
        ? reply(id, { outcome: { outcome: 'cancelled' } })
        : null
    },
    fromAgent: (message) =>
      JSON.parse(place.translate(projects)(JSON.stringify(message))) as object,
  }
}
