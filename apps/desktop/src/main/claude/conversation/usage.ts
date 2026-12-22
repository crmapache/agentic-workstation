import type { ConversationUsage } from '@shared/conversation'
import { isRecord } from '@shared/records'

import type { CliMessage } from '../cli/cli-messages'
import { numberField, recordField, recordsField } from '../cli/cli-messages'

/** Сколько контекста занимает запрос: вход плюс прочитанное и записанное в кэш. */
const promptTokens = (usage: Record<string, unknown>) =>
  numberField(usage, 'input_tokens') +
  numberField(usage, 'cache_read_input_tokens') +
  numberField(usage, 'cache_creation_input_tokens')

/** Оценка занятого контекста по ответу модели, пока идёт ход. 0 - оценить нечем. */
export const liveContextTokens = (assistant: CliMessage): number =>
  promptTokens(recordField(recordField(assistant, 'message'), 'usage'))

/**
 * Окно модели разговора из `result`; 0 - CLI не сказал. modelUsage несёт и модели субагентов, и
 * у субагента на модели с окном пошире процент считался бы от чужого окна.
 */
export const modelWindowOf = (result: CliMessage, model: string | null): number => {
  const modelUsage = recordField(result, 'modelUsage')
  const own = model ? numberField(recordField(modelUsage, model), 'contextWindow') : 0
  const models = Object.values(modelUsage).filter(isRecord)

  return own || Math.max(0, ...models.map((entry) => numberField(entry, 'contextWindow')))
}

/**
 * Контекст и окно из `result`. Верхние поля usage - сумма по всем шагам хода, поэтому
 * занятый контекст - по последнему шагу (iterations); шагов нет, а их было несколько -
 * верхним полям не верим. Окно - модели разговора, но не шире того, с которым процесс подняла
 * IDE (asked, ADR 0267): сожмёт он по нему.
 */
export const usageFromResult = (
  result: CliMessage,
  previous: ConversationUsage,
  model: string | null,
  asked: number | null = null,
): ConversationUsage => {
  const usage = recordField(result, 'usage')
  const iterations = recordsField(usage, 'iterations')
  const last = iterations.at(-1)
  const turns = numberField(result, 'num_turns')
  const contextTokens = last
    ? promptTokens(last)
    : turns <= 1
      ? promptTokens(usage)
      : previous.contextTokens
  const modelWindow = modelWindowOf(result, model)

  return {
    contextTokens: contextTokens || previous.contextTokens,
    contextWindow: Math.min(modelWindow, asked ?? modelWindow) || previous.contextWindow,
  }
}

/** Точные цифры из ответа на `get_context_usage`. Непонятный ответ - прежние цифры. */
export const usageFromContextReply = (
  reply: unknown,
  previous: ConversationUsage,
): ConversationUsage => {
  if (!isRecord(reply)) return previous

  const total = numberField(reply, 'totalTokens')
  const max = numberField(reply, 'maxTokens')

  return {
    ...previous,
    contextTokens: total || previous.contextTokens,
    contextWindow: max || previous.contextWindow,
  }
}
