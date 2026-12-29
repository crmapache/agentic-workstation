import type { Channel } from '../wire/channels'
import { LineSplitter } from '../wire/line-splitter'
import type { LineEvents, LineTransport } from '../../process/line-transport'

/** Причины закрытия, которые видит человек строкой в ленте; прочее хозяин уже сказал словами. */
const WORDS: Readonly<Record<string, string>> = {
  paused: 'The owner of this shared account has paused it.',
  spent: 'The daily limit of this shared account is used up. It resets tomorrow.',
  revoked: 'Access to this shared account was revoked.',
  expired: 'The key to this shared account has expired.',
  'host-closed': 'The app on the other computer was closed.',
  'host-gone': 'The other computer has been away for too long.',
  'guest-gone': 'The connection to the other computer was lost for too long.',
  'peer-restarted': 'The app on the other computer was restarted.',
  'guest-closed': 'This shared account was removed here.',
  'too-many': 'Too many chats at once on this shared account.',
  'too-big': 'The message is too big for a shared account.',
  protocol: 'The two apps did not understand each other. Update both of them.',
}

export const wordsOf = (reason: string): string => WORDS[reason] ?? reason

/** Дольше, чем хозяин даёт процессу дописать (EXIT_GRACE_MS), и ещё дорога. */
const STOP_MS = 9_000

/**
 * Процесс агента на компьютере хозяина глазами драйвера гостя (ADR 0309): те же строки, что у
 * местного. Обрыва связи драйвер не видит - канал его переживает; отзыв ключа и выход хозяина
 * приходят выходом процесса с причиной.
 */
export class ChannelLines implements LineTransport {
  private closed = false
  private stopping = false
  private reason = ''
  private readonly gone: Promise<void>
  private settle: () => void = () => undefined

  constructor(private readonly channel: Channel) {
    this.gone = new Promise((resolve) => {
      this.settle = resolve
    })
  }

  /** Слушать - следующим тактом: канал мог уже закрыться, а драйвер свой процесс ещё собирает. */
  listen(events: LineEvents): void {
    queueMicrotask(() => this.hear(events))
  }

  private hear(events: LineEvents) {
    const lines = new LineSplitter(events.onLine)

    this.channel.listen({
      onData: (bytes) => {
        try {
          lines.push(bytes)
        } catch (error) {
          console.warn('[sharing] поток общего аккаунта не разобрался', error)
          this.channel.close({ reason: 'protocol', code: null })
        }
      },
      onClose: ({ reason, code }) => {
        this.closed = true
        this.reason = wordsOf(reason)
        this.settle()
        events.onExit(code, this.reason)
      },
    })
  }

  get isAlive(): boolean {
    return !this.closed && !this.stopping
  }

  get isStopping(): boolean {
    return this.stopping && !this.closed
  }

  get stderr(): string {
    return this.reason
  }

  write(text: string): void {
    this.channel.write(Buffer.from(text, 'utf8'))
  }

  /**
   * Закрыть ввод; дописать и погаснуть процессу даёт хозяин. Молчит дольше своего срока (связь
   * пропала, компьютер уснул) - здесь процесса больше нет: закрытая вкладка ждать его не должна.
   */
  async stop(): Promise<void> {
    if (this.closed) return

    this.stopping = true
    this.channel.end()

    const timer = setTimeout(() => this.kill(), STOP_MS)

    await this.gone
    clearTimeout(timer)
  }

  kill(): void {
    this.stopping = true
    this.channel.close({ reason: '', code: null })
  }
}
