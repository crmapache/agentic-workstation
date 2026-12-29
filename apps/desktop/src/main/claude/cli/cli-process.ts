import { randomUUID } from 'node:crypto'

import type { ChildSpec, LineTransport } from '../../process/line-transport'
import { ChildLines } from '../../process/line-transport'
import type { CliMessage, ControlRequest } from './cli-messages'
import { parseCliLine, isControlRequest } from './cli-messages'

export type CliProcessEvents = {
  /** Любая строка потока, кроме управляющих: её разбирает лента. */
  onMessage: (message: CliMessage) => void
  /** CLI спрашивает хоста: разрешение на инструмент и подобное. */
  onControlRequest: (request: ControlRequest) => void
  /** Процесс завершился. stderrTail - последние строки stderr для журнала. */
  onExit: (code: number | null, stderrTail: string) => void
}

/** Местный процесс или процесс у хозяина чужого аккаунта (ADR 0309). */
export type CliSpawnOptions = ChildSpec | { lines: LineTransport }

/** CLI ответил на управляющий запрос отказом: текст - его, английский, человеку понятен. */
export class CliReplyError extends Error {}

/** Процесс CLI закрылся, не ответив: подробностей у этого нет. */
export class CliExitedError extends Error {
  constructor() {
    super('CLI process exited')
  }
}

type PendingControl = { resolve: (response: unknown) => void; reject: (error: Error) => void }

/**
 * Один процесс `claude` в режиме потока JSON: строки в stdin, строки из stdout.
 * Управляющие ответы на наши запросы (interrupt, set_model) сопоставляются по
 * request_id, остальное уходит слушателям. Процесс живёт в своей группе: его Bash
 * запускает дочерние процессы, и гасить надо всех (это держит транспорт, line-transport.ts).
 */
export class CliProcess {
  private readonly lines: LineTransport
  private readonly pending = new Map<string, PendingControl>()
  private exited = false

  constructor(options: CliSpawnOptions, events: CliProcessEvents) {
    this.lines = 'lines' in options ? options.lines : new ChildLines(options, 'at-once')
    this.lines.listen({
      onLine: (line) => {
        const message = parseCliLine(line)

        if (!message) return

        // Сбой в обработчике одной строки не должен рвать разбор всего потока.
        try {
          if (message.type === 'control_response') this.settleControl(message)
          else if (isControlRequest(message)) events.onControlRequest(message)
          else events.onMessage(message)
        } catch (error) {
          console.warn('[claude] строка CLI не обработалась:', message.type, error)
        }
      },
      onExit: (code, stderrTail) => {
        this.exited = true

        for (const { reject } of this.pending.values()) reject(new CliExitedError())

        this.pending.clear()
        events.onExit(code, stderrTail)
      },
    })
  }

  /** Живой и не гасится: только такому процессу можно отдавать новый ход. */
  get isAlive(): boolean {
    return !this.exited && this.lines.isAlive
  }

  /** Сигнал уже ушёл, но процесс ещё не закрылся (до KILL_GRACE_MS у зависшего CLI). */
  get isStopping(): boolean {
    return this.lines.isStopping && !this.exited
  }

  /** Строка JSON в stdin. После выхода процесса - ничего не делает. */
  write(message: object): void {
    if (this.exited) return

    this.lines.write(`${JSON.stringify(message)}\n`)
  }

  /**
   * Управляющий запрос к CLI и его ответ. requestId - свой, когда запрос потом отменяют
   * (вопрос сбоку) или ловят его строки прогресса.
   */
  control(request: Record<string, unknown>, requestId: string = randomUUID()): Promise<unknown> {
    return new Promise((resolve, reject) => {
      if (this.exited) return reject(new CliExitedError())

      this.pending.set(requestId, { resolve, reject })
      this.write({ type: 'control_request', request_id: requestId, request })
    })
  }

  /** Отменить свой управляющий запрос: CLI закончит его ответом-ошибкой. */
  cancelControl(requestId: string): void {
    if (this.pending.has(requestId)) {
      this.write({ type: 'control_cancel_request', request_id: requestId })
    }
  }

  /** Ответ на управляющий запрос CLI (разрешение на инструмент). */
  respond(requestId: string, response: Record<string, unknown>): void {
    this.write({
      type: 'control_response',
      response: { subtype: 'success', request_id: requestId, response },
    })
  }

  /** Погасить процесс и всё, что он запустил: сначала мягко, через паузу - насильно. */
  kill(): void {
    void this.stop()
  }

  /**
   * То же, но с ожиданием: обещание сбывается, когда процесс закрылся. Выход из IDE
   * ждёт его - таймер добивания в уже закрывшемся главном процессе не сработал бы.
   */
  stop(): Promise<void> {
    return this.lines.stop()
  }

  private settleControl(message: CliMessage) {
    const response = message['response'] as
      { request_id?: string; subtype?: string; error?: string; response?: unknown } | undefined
    const waiter = response?.request_id ? this.pending.get(response.request_id) : undefined

    if (!response?.request_id || !waiter) return

    this.pending.delete(response.request_id)

    if (response.subtype === 'error') waiter.reject(new CliReplyError(response.error ?? ''))
    else waiter.resolve(response.response)
  }
}
