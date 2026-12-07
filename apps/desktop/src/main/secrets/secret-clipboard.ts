import { createHash } from 'node:crypto'

import { SECRET_CLIPBOARD_MS } from '@shared/secrets'

/** Буфер обмена системы: то, что нужно секрету. */
export type ClipboardPort = {
  /** Записать секрет; на маке - с пометкой «скрытое». */
  write: (text: string) => Promise<void>
  readText: () => Promise<string>
  clear: () => void
}

const digest = (text: string) => createHash('sha256').update(text).digest('hex')

/**
 * Секрет в буфер по кнопке человека (ADR 0168): копирует главный процесс, окно значения не
 * держит. Через 30 с буфер чистится, если в нём всё ещё этот секрет: скопированное человеком
 * после - его, его не трогаем. Помнит не сам секрет, а его отпечаток.
 */
export class SecretClipboard {
  private timer: ReturnType<typeof setTimeout> | null = null
  private copied: string | null = null

  constructor(
    private readonly port: ClipboardPort,
    private readonly now: () => number = Date.now,
  ) {}

  /** Скопировать; ответ - когда буфер очистится. */
  async copy(value: string): Promise<number> {
    await this.port.write(value)
    this.copied = digest(value)

    if (this.timer) clearTimeout(this.timer)

    this.timer = setTimeout(() => void this.clearOwn(), SECRET_CLIPBOARD_MS)

    return this.now() + SECRET_CLIPBOARD_MS
  }

  /** Выход из IDE: свой секрет не оставлять в буфере дольше обещанного. */
  dispose(): Promise<void> {
    return this.clearOwn()
  }

  private async clearOwn() {
    if (this.timer) clearTimeout(this.timer)

    const copied = this.copied

    this.timer = null
    this.copied = null

    if (!copied) return

    try {
      if (digest(await this.port.readText()) === copied) this.port.clear()
    } catch (error) {
      console.warn('[secrets] буфер обмена не очистился', error)
    }
  }
}
