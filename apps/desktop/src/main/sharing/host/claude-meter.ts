import { isRecord } from '@shared/records'
import type { ShareUsage } from '@shared/sharing'

/** Знаков на токен - у вопросов сбоку: их расхода CLI не называет. */
const CHARS_PER_TOKEN = 4

const count = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0

/** Свежий ввод, записанное в кэш и ответ; прочитанное из кэша не считается. */
const tokensOf = (usage: unknown): number =>
  isRecord(usage)
    ? count(usage['input_tokens']) +
      count(usage['cache_creation_input_tokens']) +
      count(usage['output_tokens'])
    : 0

/**
 * Расход Claude Code - по каждому ответу модели, а не по итогу хода: ход, оборванный на середине,
 * тоже стоил денег. Итог поправляет счёт точной суммой.
 */
export class ClaudeMeter {
  /** Уже учтённое в идущем ходе. */
  private counted = 0

  read(message: Record<string, unknown>): ShareUsage | null {
    const { type } = message

    if (type === 'stream_event') return this.partial(message['event'])
    // У помощников потока по буквам нет: их ответы приходят целиком.
    if (type === 'assistant' && typeof message['parent_tool_use_id'] === 'string') {
      const body = isRecord(message['message']) ? message['message'] : {}

      return this.add(tokensOf(body['usage']))
    }

    if (type === 'control_response') return this.aside(message['response'])
    if (type !== 'result') return null

    const rest = Math.max(0, tokensOf(message['usage']) - this.counted)
    const turns = this.counted + rest > 0 ? 1 : 0

    this.counted = 0

    // Продолженная сессия начинает с пустого итога: ответа за ним нет.
    return turns > 0 ? { turns, tokens: rest } : null
  }

  private partial(event: unknown): ShareUsage | null {
    if (!isRecord(event)) return null
    if (event['type'] === 'message_delta') return this.add(tokensOf(event['usage']))
    if (event['type'] !== 'message_start' || !isRecord(event['message'])) return null

    const usage = event['message']['usage']

    // Ответ ещё не написан: его считает message_delta.
    return this.add(tokensOf(isRecord(usage) ? { ...usage, output_tokens: 0 } : null))
  }

  /** Вопрос сбоку и имя вкладки идут мимо хода: ответ - словами, расход - по их длине. */
  private aside(response: unknown): ShareUsage | null {
    const body = isRecord(response) && isRecord(response['response']) ? response['response'] : {}
    const said = typeof body['response'] === 'string' ? body['response'] : body['title']

    return typeof said === 'string' && said !== ''
      ? { turns: 0, tokens: Math.ceil(said.length / CHARS_PER_TOKEN) }
      : null
  }

  private add(tokens: number): ShareUsage | null {
    if (tokens === 0) return null

    this.counted += tokens

    return { turns: 0, tokens }
  }
}
