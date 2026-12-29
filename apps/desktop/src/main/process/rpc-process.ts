import type { LineTransport } from './line-transport'
import type { RpcId, RpcLine, RpcDialect } from './rpc-lines'
import { requestLine, parseRpcLine, responseLine, notificationLine } from './rpc-lines'

export type RpcProcessEvents = {
  onNotification: (method: string, params: unknown) => void
  /** Запрос сервера к клиенту: вопрос разрешения, форма. Ответ - respond / respondError. */
  onServerRequest: (id: RpcId, method: string, params: unknown) => void
  onExit: (code: number | null, stderrTail: string) => void
}

export type RpcProcessSpec = {
  /** Процесс: местный (ChildLines) или на компьютере хозяина общего аккаунта. */
  lines: LineTransport
  /** Как писать строки: Codex - без поля версии, агенты ACP - JSON-RPC 2.0. */
  dialect: RpcDialect
  /** Кто это для журнала и текста «процесс кончился»: `codex app-server`, `ACP agent`. */
  label: string
}

/** Ответ с ошибкой JSON-RPC; data - подробности (у ACP «Internal error» причина - там). */
export class RpcReplyError extends Error {
  constructor(
    readonly code: number,
    message: string,
    readonly data: unknown = undefined,
  ) {
    super(message)
  }
}

/** Процесс кончился, ответа не будет. */
export class RpcExitedError extends Error {
  constructor(label: string) {
    super(`${label} exited`)
  }
}

type Waiter = { resolve: (result: unknown) => void; reject: (error: Error) => void }

/**
 * Построчный JSON-RPC с процессом агента - общее у `codex app-server` (ADR 0083) и агентов ACP
 * (ADR 0092): ответы по id, срок запроса, отказ ждущим на выходе. Сам процесс, его остановка и хвост
 * stderr - у транспорта (line-transport.ts). Рукопожатие и методы - у драйвера: ядро о протоколе не
 * знает. Запросы сервера уходят наружу событием и ждут ответа без срока - человек решает сколько
 * угодно.
 */
export class RpcProcess {
  private readonly lines: LineTransport
  private readonly waiting = new Map<number, Waiter>()
  private readonly dialect: RpcDialect
  private readonly label: string
  private nextId = 1
  private exited = false

  constructor(spec: RpcProcessSpec, events: RpcProcessEvents) {
    this.dialect = spec.dialect
    this.label = spec.label
    this.lines = spec.lines
    this.lines.listen({
      onLine: (line) => {
        const message = parseRpcLine(line)

        if (!message) return

        // Сбой в обработчике одной строки не должен рвать разбор всего потока.
        try {
          this.take(message, events)
        } catch (error) {
          console.warn(`[rpc] строка ${this.label} не обработалась:`, message.kind, error)
        }
      },
      onExit: (code, stderrTail) => {
        this.exited = true

        for (const waiter of this.waiting.values()) waiter.reject(new RpcExitedError(this.label))

        this.waiting.clear()
        events.onExit(code, stderrTail)
      },
    })
  }

  get isAlive(): boolean {
    return !this.exited && this.lines.isAlive
  }

  get isStopping(): boolean {
    return this.lines.isStopping && !this.exited
  }

  /** Последние строки stderr: причина отказа или падения. */
  get stderr(): string {
    return this.lines.stderr
  }

  /**
   * Запрос; ответ - result, ошибка сервера - RpcReplyError. Срок 0 - без срока (ход ждёт
   * человека сколько угодно): выход процесса и так отклонит запрос. Текст отказа по сроку
   * уходит в ленту - по-английски.
   */
  send(method: string, params: unknown, timeoutMs: number): Promise<unknown> {
    if (this.exited) return Promise.reject(new RpcExitedError(this.label))

    const id = this.nextId

    this.nextId += 1

    return new Promise((resolve, reject) => {
      const timer =
        timeoutMs > 0
          ? setTimeout(() => {
              this.waiting.delete(id)
              reject(
                new Error(
                  `The agent did not answer ${method} in ${Math.round(timeoutMs / 1000)} s`,
                ),
              )
            }, timeoutMs)
          : null

      timer?.unref()
      this.waiting.set(id, {
        resolve: (result) => {
          if (timer) clearTimeout(timer)
          resolve(result)
        },
        reject: (error) => {
          if (timer) clearTimeout(timer)
          reject(error)
        },
      })
      this.write(requestLine(id, method, params, this.dialect))
    })
  }

  /** Уведомление серверу (без ответа). */
  notify(method: string, params?: unknown): void {
    this.write(notificationLine(method, params, this.dialect))
  }

  /** Ответ на запрос сервера. */
  respond(id: RpcId, result: unknown): void {
    this.write(responseLine(id, { result }, this.dialect))
  }

  respondError(id: RpcId, code: number, message: string): void {
    this.write(responseLine(id, { error: { code, message } }, this.dialect))
  }

  /**
   * Остановка: закрыть stdin - сервер дописывает журнал и выходит сам; не вышел за паузу -
   * сигнал группе (SIGTERM, потом SIGKILL).
   */
  stop(): Promise<void> {
    return this.exited ? Promise.resolve() : this.lines.stop()
  }

  kill(): void {
    this.lines.kill()
  }

  private take(message: RpcLine, events: RpcProcessEvents) {
    if (message.kind === 'notification')
      return events.onNotification(message.method, message.params)
    if (message.kind === 'request')
      return events.onServerRequest(message.id, message.method, message.params)

    const id = typeof message.id === 'number' ? message.id : Number(message.id)
    const waiter = this.waiting.get(id)

    if (!waiter) return

    this.waiting.delete(id)

    if (message.error) {
      waiter.reject(
        new RpcReplyError(message.error.code, message.error.message, message.error.data),
      )
    } else waiter.resolve(message.result)
  }

  private write(line: string) {
    if (!this.exited) this.lines.write(line)
  }
}
