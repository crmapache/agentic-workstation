import type { ChildProcessWithoutNullStreams } from 'node:child_process'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { setTimeout as delay } from 'node:timers/promises'

import { SPAWN_DETACHED } from '../platform'
import { launchTarget } from '../windows/cmd-launch'
import { ProcessGroup } from './process-group'
import { RPC_STDERR_TAIL_CHARS, RPC_STDIN_CLOSE_GRACE_MS } from './process.constants'
import type { RpcId, RpcLine, RpcDialect } from './rpc-lines'
import { requestLine, parseRpcLine, responseLine, notificationLine } from './rpc-lines'
import type { Environment } from './shell-env'

export type RpcProcessEvents = {
  onNotification: (method: string, params: unknown) => void
  /** Запрос сервера к клиенту: вопрос разрешения, форма. Ответ - respond / respondError. */
  onServerRequest: (id: RpcId, method: string, params: unknown) => void
  onExit: (code: number | null, stderrTail: string) => void
}

export type RpcProcessSpawn = {
  binary: string
  args: string[]
  cwd: string
  env: Environment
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
 * Процесс с построчным JSON-RPC через stdin и stdout - общее у `codex app-server` (ADR 0083) и
 * агентов ACP (ADR 0092): запуск (обёртка `.cmd` на Windows - через cmd.exe), группа процессов
 * IDE (выход IDE его дождётся), хвост stderr, ответы по id, срок запроса, отказ ждущим на выходе,
 * остановка. Рукопожатие и методы - у драйвера: ядро о протоколе не знает. Запросы сервера уходят
 * наружу событием и ждут ответа без срока - человек решает сколько угодно.
 */
export class RpcProcess {
  private readonly child: ChildProcessWithoutNullStreams
  private readonly group: ProcessGroup
  private readonly waiting = new Map<number, Waiter>()
  private readonly dialect: RpcDialect
  private readonly label: string
  private nextId = 1
  private stderrTail = ''
  private exited = false

  constructor(spec: RpcProcessSpawn, events: RpcProcessEvents) {
    const target = launchTarget(spec.binary, spec.args)

    this.dialect = spec.dialect
    this.label = spec.label
    this.child = spawn(target.file, target.args, {
      cwd: spec.cwd,
      env: spec.env,
      detached: SPAWN_DETACHED,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsVerbatimArguments: target.verbatim,
    })
    this.group = new ProcessGroup(this.child)

    createInterface({ input: this.child.stdout }).on('line', (line) => {
      const message = parseRpcLine(line)

      if (!message) return

      // Сбой в обработчике одной строки не должен рвать разбор всего потока.
      try {
        this.take(message, events)
      } catch (error) {
        console.warn(`[rpc] строка ${this.label} не обработалась:`, message.kind, error)
      }
    })

    this.child.stderr.setEncoding('utf8')
    this.child.stderr.on('data', (chunk: string) => {
      this.stderrTail = (this.stderrTail + chunk).slice(-RPC_STDERR_TAIL_CHARS)
    })
    // Ошибка записи в stdin умершего процесса: сам выход придёт событием close.
    this.child.stdin.on('error', () => undefined)
    this.child.on('error', (error: Error) => {
      this.stderrTail = `${this.stderrTail}\n${error.message}`.slice(-RPC_STDERR_TAIL_CHARS)
    })
    this.child.on('close', (code) => {
      this.exited = true

      for (const waiter of this.waiting.values()) waiter.reject(new RpcExitedError(this.label))

      this.waiting.clear()
      events.onExit(code, this.stderrTail)
    })
  }

  get isAlive(): boolean {
    return !this.exited && !this.group.isStopping
  }

  get isStopping(): boolean {
    return this.group.isStopping && !this.exited
  }

  /** Последние строки stderr: причина отказа или падения. */
  get stderr(): string {
    return this.stderrTail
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
  async stop(): Promise<void> {
    if (this.exited) return

    this.child.stdin.end()

    await Promise.race([this.group.closed, delay(RPC_STDIN_CLOSE_GRACE_MS)])

    if (!this.exited) await this.group.stop()
  }

  kill(): void {
    this.group.kill()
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
    if (!this.exited) this.child.stdin.write(line)
  }
}
