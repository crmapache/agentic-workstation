/** Сколько печатаемого ответа держать для подключившегося посреди хода. */
const MAX_CHARS = 256 * 1024

/**
 * Ответ, который печатается прямо сейчас, сложенный из дельт потока (как SessionStream
 * в ACC). Дельты в журнал не идут - их сменит готовый блок, - а телефон, вошедший
 * посреди хода, получает сложенное целиком и дальше ловит живые.
 */
export class StreamFold {
  private text = ''
  private thinking = ''

  /** true - строка была дельтой потока: живая, в журнал не пишется. */
  accept(event: Record<string, unknown>): boolean {
    if (event['type'] === 'stream_event') {
      this.append(event)

      return true
    }

    if (event['type'] === 'assistant' && !event['parent_tool_use_id']) this.clear()

    return false
  }

  get isEmpty(): boolean {
    return !this.text && !this.thinking
  }

  get folded(): { text: string; thinking: string } {
    return { text: this.text, thinking: this.thinking }
  }

  clear(): void {
    this.text = ''
    this.thinking = ''
  }

  private append(event: Record<string, unknown>) {
    if (event['parent_tool_use_id']) return

    const inner = event['event'] as { type?: unknown; delta?: Record<string, unknown> } | undefined

    if (inner?.type !== 'content_block_delta' || !inner.delta) return

    const { delta } = inner

    if (delta['type'] === 'text_delta' && typeof delta['text'] === 'string') {
      this.text = (this.text + delta['text']).slice(-MAX_CHARS)
    }

    if (delta['type'] === 'thinking_delta' && typeof delta['thinking'] === 'string') {
      this.thinking = (this.thinking + delta['thinking']).slice(-MAX_CHARS)
    }
  }
}
