import { isRecord } from '@shared/records'
import type { ShareUsage } from '@shared/sharing'

const count = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0

/**
 * Расход из уведомлений Codex: `last` - один ответ модели. Прочитанное из кэша не считается: в
 * длинном разговоре его миллионы, а аккаунту оно почти ничего не стоит.
 */
export const codexSpent = (message: Record<string, unknown>): ShareUsage | null => {
  const params = isRecord(message['params']) ? message['params'] : {}

  if (message['method'] === 'turn/completed') return { turns: 1, tokens: 0 }
  if (message['method'] !== 'thread/tokenUsage/updated') return null

  const usage = isRecord(params['tokenUsage']) ? params['tokenUsage'] : {}
  const last = isRecord(usage['last']) ? usage['last'] : {}
  const fresh = Math.max(0, count(last['inputTokens']) - count(last['cachedInputTokens']))
  const tokens = fresh + count(last['outputTokens'])

  return tokens > 0 ? { turns: 0, tokens } : null
}
