import { isRecord } from '@shared/records'
import type { ShareUsage } from '@shared/sharing'

/** Знаков на токен, когда агент расхода не назвал. */
const CHARS_PER_TOKEN = 4

/** Как часто пополнять счёт посреди хода. */
const STEP_TOKENS = 2_000

const count = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0

const textIn = (block: unknown): number =>
  isRecord(block) && typeof block['text'] === 'string' ? block['text'].length : 0

/** Сколько слов модели в обновлении: ответ, рассуждение, вход вызова и то, что он вернул. */
const wordsIn = (update: Record<string, unknown>): number => {
  const { sessionUpdate: kind, content, rawInput } = update

  if (kind === 'agent_message_chunk' || kind === 'agent_thought_chunk') return textIn(content)
  if (kind === 'tool_call') return isRecord(rawInput) ? JSON.stringify(rawInput).length : 0
  if (kind !== 'tool_call_update' || !Array.isArray(content)) return 0

  return content.reduce<number>((sum, one) => sum + (isRecord(one) ? textIn(one['content']) : 0), 0)
}

/**
 * Расход хода у агента ACP: протокол позволяет назвать его в конце хода, но обещает не каждый агент.
 * Не назвал - считаем по словам: потолок ключа должен хоть что-то держать. Меню команд и прочее
 * служебное словами модели не бывает.
 */
export class AcpMeter {
  private words = 0
  /** Уже учтённое в идущем ходе. */
  private counted = 0

  /** Сообщение гостя: его модель читает. */
  asked({ method, params }: Record<string, unknown>): void {
    const prompt = method === 'session/prompt' && isRecord(params) ? params['prompt'] : null

    if (!Array.isArray(prompt)) return

    this.words += prompt.reduce<number>((sum, block) => sum + textIn(block), 0)
  }

  read(message: Record<string, unknown>): ShareUsage | null {
    const { result, params } = message

    if (message['method'] === 'session/update' && isRecord(params) && isRecord(params['update'])) {
      this.words += wordsIn(params['update'])
    }

    if (!isRecord(result) || typeof result['stopReason'] !== 'string') return this.soFar()

    const usage = isRecord(result['usage']) ? result['usage'] : {}
    const exact =
      count(usage['inputTokens']) +
      count(usage['cachedWriteTokens']) +
      count(usage['outputTokens']) +
      count(usage['thoughtTokens'])
    const tokens = (exact || Math.ceil(this.words / CHARS_PER_TOKEN)) - this.counted

    this.words = 0
    this.counted = 0

    return { turns: 1, tokens }
  }

  /** Ход ещё идёт, а написано уже много: оборвётся - и это было потрачено. */
  private soFar(): ShareUsage | null {
    const tokens = Math.ceil(this.words / CHARS_PER_TOKEN) - this.counted

    if (tokens < STEP_TOKENS) return null

    this.counted += tokens

    return { turns: 0, tokens }
  }
}
