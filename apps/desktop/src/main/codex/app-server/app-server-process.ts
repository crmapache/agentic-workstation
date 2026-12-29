import type { ChildSpec, LineTransport } from '../../process/line-transport'
import { ChildLines } from '../../process/line-transport'
import { RPC_METHOD_NOT_FOUND } from '../../process/process.constants'
import type { RpcId } from '../../process/rpc-lines'
import { RpcProcess } from '../../process/rpc-process'
import { REQUEST_TIMEOUT_MS, HANDSHAKE_TIMEOUT_MS } from './app-server.constants'

export type AppServerEvents = {
  onNotification: (method: string, params: unknown) => void
  /** Запрос сервера к клиенту: вопрос разрешения, выбор. Ответ - respond / respondError. */
  onServerRequest: (id: RpcId, method: string, params: unknown) => void
  onExit: (code: number | null, stderrTail: string) => void
}

/** Кто мы для Codex (clientInfo рукопожатия). */
type Client = { name: string; title: string; version: string }

export type AppServerSpawn = { client: Client } & (
  | /** Местный процесс; аргументы - после `app-server`, у нас это только `-c ключ=значение`. */
    ChildSpec
    /** Процесс у хозяина общего аккаунта (ADR 0309): аргументы и окружение собирает он. */
  | { lines: LineTransport }
)

/**
 * Процесс `codex app-server` (ADR 0083, протокол - docs/plan-providers/30-codex.md): построчный
 * JSON-RPC без поля версии поверх общего ядра (process/rpc-process.ts). Своё здесь - только
 * рукопожатие: запросы до него ждут его, у каждого - срок; ошибка сервера - RpcReplyError.
 */
export class AppServerProcess {
  private readonly rpc: RpcProcess
  private readonly ready: Promise<void>

  constructor(spawnSpec: AppServerSpawn, events: AppServerEvents) {
    const lines =
      'lines' in spawnSpec
        ? spawnSpec.lines
        : new ChildLines({ ...spawnSpec, args: ['app-server', ...spawnSpec.args] })

    this.rpc = new RpcProcess({ lines, dialect: 'bare', label: 'codex app-server' }, events)
    this.ready = this.handshake(spawnSpec.client)
    // Рукопожатие не вышло - запросы откажут сами, а процесс гасится: без него он бесполезен.
    this.ready.catch(() => void this.stop())
  }

  get isAlive(): boolean {
    return this.rpc.isAlive
  }

  get isStopping(): boolean {
    return this.rpc.isStopping
  }

  /** Запрос после рукопожатия; ответ - result, ошибка сервера - RpcReplyError. */
  async request(
    method: string,
    params?: unknown,
    timeoutMs = REQUEST_TIMEOUT_MS,
  ): Promise<unknown> {
    await this.ready

    return this.rpc.send(method, params, timeoutMs)
  }

  /** Уведомление серверу (без ответа). */
  notify(method: string, params?: unknown): void {
    this.rpc.notify(method, params)
  }

  /** Ответ на запрос сервера. */
  respond(id: RpcId, result: unknown): void {
    this.rpc.respond(id, result)
  }

  respondError(id: RpcId, code: number, message: string): void {
    this.rpc.respondError(id, code, message)
  }

  /**
   * Остановка как у amazing-codex: закрыть stdin - сервер дописывает журнал и выходит сам;
   * не вышел за паузу - сигнал группе (SIGTERM, потом SIGKILL).
   */
  stop(): Promise<void> {
    return this.rpc.stop()
  }

  kill(): void {
    this.rpc.kill()
  }

  private async handshake(client: AppServerSpawn['client']): Promise<void> {
    // Без experimentalApi план и вопросы с вариантами молча не работают.
    await this.rpc.send(
      'initialize',
      { clientInfo: client, capabilities: { experimentalApi: true } },
      HANDSHAKE_TIMEOUT_MS,
    )
    this.notify('initialized')
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Вид запроса для журнала: режим формы и пометка Codex, без аргументов и текста. */
const shapeOf = (params: unknown): string[] => {
  if (!isRecord(params)) return []

  const meta = isRecord(params['_meta']) ? params['_meta'] : {}

  return [params['mode'], meta['codex_approval_kind']].filter(
    (part): part is string => typeof part === 'string',
  )
}

/**
 * Ответ «такого запроса не знаю» - для запросов сервера, которых клиент не умеет. Отказ
 * пишется в журнал: модели Codex передаёт его как отказ человека («user rejected»), и без
 * записи новый вид вопроса молча ломал бы работу, а человек не видел бы никакого вопроса.
 */
export const refuseUnknown = (
  server: AppServerProcess,
  id: RpcId,
  method: string,
  params?: unknown,
): void => {
  console.warn('[codex] запрос сервера без поддержки, отказ:', method, ...shapeOf(params))
  server.respondError(id, RPC_METHOD_NOT_FOUND, `Unsupported request: ${method}`)
}
