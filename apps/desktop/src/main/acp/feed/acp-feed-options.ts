import type { ImageAttachment } from '@shared/conversation'
import type { ToolAction } from '@shared/conversation-feed'

import type { AcpToolCall } from '../protocol/acp-types'

/** Как вызов выглядит в ленте: имя инструмента, вход, вид действия. */
export type AcpToolView = { name: string; input: Record<string, unknown>; action: ToolAction }

/**
 * Что агент знает о своих вызовах сверх схемы ACP (драйвер): имя инструмента, коннектор MCP,
 * вопрос, артефакт. base - разбор по общим полям.
 */
export type AcpToolLens = (call: AcpToolCall, base: AcpToolView) => AcpToolView

/** Устойчивая часть id вызова: у Kimi в живом потоке и при повторе разный номер до двоеточия. */
export type AcpToolId = (toolCallId: string) => string

/** Отчёт фоновой задачи: чем кончилась (completed, failed, lost…) и что это, словами агента. */
export type AcpBackgroundReport = { status: string; what: string }

/**
 * Что агент повторил «сообщением человека» (`user_message_chunk` при `session/load`): Kimi так
 * повторяет и свои вставки. person - слова человека, как их показать; agent - ход начал сам агент
 * (отчёт фоновой задачи встаёт отметкой ленты); none - вставка посреди хода, ленте не нужна.
 */
export type AcpReplayedPrompt =
  | { kind: 'person'; text: string }
  | { kind: 'agent'; report: AcpBackgroundReport | null }
  | { kind: 'none' }

/** Чьи слова в повторе истории - знает драйвер агента (`AcpAgent.prompts`). */
export type AcpPromptReader = (text: string) => AcpReplayedPrompt

/**
 * Своё сборщика ленты ACP: картинки сообщений, часы, что агент знает о своих вызовах и о повторе
 * истории (драйвер): чьи слова, когда написаны. idPrefix - у ленты повтора истории: её элементы не
 * совпадут с живыми.
 */
export type AcpFeedOptions = {
  thumbnail?: (image: ImageAttachment) => string
  now?: () => number
  lens?: AcpToolLens
  toolId?: AcpToolId
  prompts?: AcpPromptReader
  /** Время сообщения человека из повтора истории по тексту куска; null - не известно. */
  timeOf?: (text: string) => number | null
  idPrefix?: string
}

/** Агент без своего: вызовы - по общим полям, всё повторённое человеком - слова человека. */
export const FEED_DEFAULTS: Required<AcpFeedOptions> = {
  thumbnail: () => '',
  now: Date.now,
  lens: (_call, base) => base,
  toolId: (id) => id,
  prompts: (text) => ({ kind: 'person', text }),
  timeOf: () => null,
  idPrefix: '',
}
