import { isRecord } from '@shared/records'
import type { ShareUsage } from '@shared/sharing'

/** Знаков на токен - когда провайдер расхода не назвал: лучше посчитать примерно, чем не посчитать. */
const CHARS_PER_TOKEN = 4

/** Ответ без потока приходит одним JSON: столько его держать, чтобы разобрать целиком. */
const BODY_MAX_CHARS = 8 * 1024 * 1024

const count = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0

type Answer = { tokens: number | null; chars: number; ended: boolean }

/** Что в куске ответа: расход, если его назвали, сколько написано и кончила ли модель сама. */
const readPiece = (value: unknown): Answer => {
  const piece = isRecord(value) ? value : {}
  const usage = isRecord(piece['usage']) ? piece['usage'] : null
  const details =
    usage && isRecord(usage['prompt_tokens_details']) ? usage['prompt_tokens_details'] : {}
  const choices: unknown[] = Array.isArray(piece['choices']) ? piece['choices'] : []
  const [choice] = choices
  const said = isRecord(choice) ? (choice['delta'] ?? choice['message']) : null

  return {
    tokens: usage
      ? Math.max(0, count(usage['prompt_tokens']) - count(details['cached_tokens'])) +
        count(usage['completion_tokens'])
      : null,
    chars: isRecord(said) ? JSON.stringify(said).length : 0,
    ended: isRecord(choice) && choice['finish_reason'] === 'stop',
  }
}

/**
 * Расход запроса к модели хозяина (ADR 0309). Ввод ложится в счёт сразу, примерно: потолок видят и
 * запросы, идущие разом. Конец ответа поправляет счёт точным расходом провайдера, а не назвал он его
 * или ответ оборвался - остаётся оценка: потолок, который не считает, ничего не держит.
 */
export class ModelMeter {
  private readonly decoder = new TextDecoder()
  private readonly reserved: number
  private rest = ''
  private exact: number | null = null
  private chars = 0
  private ended = false
  private settled = false

  constructor(
    bodyChars: number,
    private readonly spend: (spent: ShareUsage) => void,
  ) {
    this.reserved = Math.ceil(bodyChars / CHARS_PER_TOKEN)
    spend({ turns: 0, tokens: this.reserved })
  }

  take(bytes: Uint8Array): void {
    this.rest += this.decoder.decode(bytes, { stream: true })

    const lines = this.rest.split('\n')

    this.rest = lines.pop() ?? ''
    for (const line of lines) this.line(line)
    // Одна строка без конца - не ответ модели: считать её незачем, а держать - память.
    if (this.rest.length > BODY_MAX_CHARS) this.rest = ''
  }

  /** Ответ кончился или оборвался; ok нет - модель отказала, и платить не за что. */
  settle(ok: boolean): void {
    if (this.settled) return

    this.settled = true
    this.line(this.rest)

    const tokens = ok ? (this.exact ?? this.reserved + Math.ceil(this.chars / CHARS_PER_TOKEN)) : 0

    this.spend({ turns: ok && this.ended ? 1 : 0, tokens: tokens - this.reserved })
  }

  private line(line: string) {
    const text = line.replace(/^data:/, '').trim()

    if (!text.startsWith('{')) return

    try {
      const { tokens, chars, ended } = readPiece(JSON.parse(text))

      this.exact = tokens ?? this.exact
      this.chars += chars
      this.ended ||= ended
    } catch {
      // Кусок не JSON - не расход: счёт остаётся по оценке.
    }
  }
}
