import { isRecord } from '@shared/records'

/**
 * Что гость просит вместе с агентом (ADR 0309). Приходит с чужого компьютера: хозяин берёт только
 * проверенные поля, а аргументы процесса собирает сам.
 */
export type AgentRequest = {
  /** Ключ к исполнителю команд гостя (Codex); пусто - процесс без рук: модели, лимиты, история. */
  handsToken: string
  gateway: {
    /** Ключ шлюза коннекторов гостя для этого разговора. */
    token: string
    servers: string[]
    /** Правила «без вопроса», как у своих разговоров гостя: `mcp__сервер` или с инструментом. */
    allowed: string[]
  } | null
}

const SERVER = /^[a-z0-9][a-z0-9-]{0,63}$/

const RULE = /^mcp__[A-Za-z0-9_-]{1,200}$/

const TOKEN = /^[A-Za-z0-9_-]{16,200}$/

const matching = (value: unknown, pattern: RegExp, max: number): string[] =>
  (Array.isArray(value) ? value : [])
    .filter((one): one is string => typeof one === 'string' && pattern.test(one))
    .slice(0, max)

export const parseGateway = (value: unknown): AgentRequest['gateway'] => {
  if (!isRecord(value)) return null

  const { token } = value
  const servers = matching(value['servers'], SERVER, 64)

  if (typeof token !== 'string' || !TOKEN.test(token) || servers.length === 0) return null

  return { token, servers, allowed: matching(value['allowed'], RULE, 500) }
}

/** Просьба гостя; ключ к исполнителю не ключ - null. */
export const parseAgentRequest = (value: Record<string, unknown>): AgentRequest | null => {
  const { handsToken = '' } = value

  if (handsToken !== '' && (typeof handsToken !== 'string' || !TOKEN.test(handsToken))) return null

  return { handsToken, gateway: parseGateway(value['gateway']) }
}
