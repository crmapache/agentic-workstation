import type { AcpInitializeResult } from '../protocol/acp-types'
import type { LineTransport } from '../../process/line-transport'
import { ChildLines } from '../../process/line-transport'
import { RPC_METHOD_NOT_FOUND } from '../../process/process.constants'
import type { RpcId } from '../../process/rpc-lines'
import { RpcProcess, RpcReplyError } from '../../process/rpc-process'
import type { Environment } from '../../process/shell-env'
import {
  ACP_AUTH_REQUIRED,
  ACP_PROTOCOL_VERSION,
  ACP_REQUEST_TIMEOUT_MS,
  ACP_HANDSHAKE_TIMEOUT_MS,
} from './acp.constants'

/** Запрос агента к клиенту: ответ - результат, отказ - RpcReplyError с кодом. */
export type AcpAgentRequestHandler = (method: string, params: unknown) => Promise<unknown>

export type AcpProcessEvents = {
  onNotification: (method: string, params: unknown) => void
  /** Запрос агента (разрешение, форма); незнакомый - отказ `-32601`. */
  onRequest: AcpAgentRequestHandler
  onExit: (code: number | null, stderrTail: string) => void
}

/** Откуда процесс агента: местный или у хозяина чужого аккаунта (ADR 0309). */
export type AcpSource =
  | {
      binary: string
      /** Аргументы целиком: у `agy` - `acp --gemini-dir ...`, у Kimi - `acp`. */
      args: string[]
      cwd: string
      env: Environment
    }
  | { lines: LineTransport }

export type AcpSpawn = AcpSource & {
  /** Что IDE объявляет агенту (`clientCapabilities`). */
  capabilities: Record<string, unknown>
  version: string
}

/**
 * Процесс агента ACP (ADR 0092): JSON-RPC 2.0 построчно поверх общего ядра с `codex app-server`
 * (process/rpc-process.ts). Своё здесь - рукопожатие `initialize` (запросы до него ждут его) и
 * ответы на запросы агента обработчиком-промисом: разрешение и форма ждут человека без срока.
 */
export class AcpProcess {
  /** Ответ `initialize`: что умеет агент, как в него войти. */
  readonly initialized: Promise<AcpInitializeResult>
  private readonly rpc: RpcProcess

  constructor(spec: AcpSpawn, events: AcpProcessEvents) {
    this.rpc = new RpcProcess(
      {
        lines: 'lines' in spec ? spec.lines : new ChildLines(spec),
        dialect: 'jsonrpc2',
        label: 'ACP agent',
      },
      {
        onNotification: events.onNotification,
        onServerRequest: (id, method, params) => this.answer(id, method, params, events),
        onExit: events.onExit,
      },
    )
    this.initialized = this.rpc.send(
      'initialize',
      {
        protocolVersion: ACP_PROTOCOL_VERSION,
        clientCapabilities: spec.capabilities,
        clientInfo: {
          name: 'agentic-workstation',
          title: 'Agentic Workstation',
          version: spec.version,
        },
      },
      ACP_HANDSHAKE_TIMEOUT_MS,
    ) as Promise<AcpInitializeResult>
    // Рукопожатие не вышло - запросы откажут сами, а процесс гасится: без него он бесполезен.
    this.initialized.catch(() => void this.stop())
  }

  get isAlive(): boolean {
    return this.rpc.isAlive
  }

  get isStopping(): boolean {
    return this.rpc.isStopping
  }

  /** Последние строки stderr: причина отказа или падения. */
  get stderr(): string {
    return this.rpc.stderr
  }

  /**
   * Запрос после рукопожатия; ответ - result, ошибка агента - RpcReplyError. Срок 0 - без срока
   * (ход ждёт человека сколько угодно).
   */
  async request(
    method: string,
    params?: unknown,
    timeoutMs = ACP_REQUEST_TIMEOUT_MS,
  ): Promise<unknown> {
    await this.initialized

    return this.rpc.send(method, params, timeoutMs)
  }

  /** Уведомление агенту (без ответа): `session/cancel`. */
  notify(method: string, params?: unknown): void {
    this.rpc.notify(method, params)
  }

  /**
   * Остановка: закрыть stdin - агент дописывает разговор и выходит сам; не вышел за паузу -
   * сигнал группе (SIGTERM, потом SIGKILL).
   */
  stop(): Promise<void> {
    return this.rpc.stop()
  }

  kill(): void {
    this.rpc.kill()
  }

  /** Запрос агента: обработчик сессии отвечает, когда решит человек; незнакомый - отказ. */
  private answer(id: RpcId, method: string, params: unknown, events: AcpProcessEvents) {
    events.onRequest(method, params).then(
      (result) => this.rpc.respond(id, result ?? {}),
      (error: unknown) => {
        const code = error instanceof RpcReplyError ? error.code : RPC_METHOD_NOT_FOUND
        const text = error instanceof Error ? error.message : `Unsupported request: ${method}`

        this.rpc.respondError(id, code, text)
      },
    )
  }
}

/**
 * Текст сбоя для ленты: сообщение JSON-RPC и подробности из `data` - у «Internal error» причина
 * (отказ Google, квота) лежит только там.
 */
export const errorTextOf = (error: unknown): string => {
  if (!(error instanceof Error)) return String(error)
  if (!(error instanceof RpcReplyError)) return error.message

  const { data } = error
  const fields =
    typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : null
  const detail =
    typeof data === 'string'
      ? data
      : [fields?.['details'], fields?.['message'], fields?.['error']].find(
          (one): one is string => typeof one === 'string' && one !== '',
        )

  return detail && !error.message.includes(detail) ? `${error.message}: ${detail}` : error.message
}

/** Агент отказал, потому что в него не вошли (`-32000` «Authentication required»). */
export const isAuthError = (error: unknown): boolean =>
  error instanceof RpcReplyError &&
  (error.code === ACP_AUTH_REQUIRED || /authentication required/i.test(error.message))

/** Отказ на запрос агента, которого клиент не умеет (`fs/*`, `terminal/*`). */
export const unsupported = (method: string): Promise<never> =>
  Promise.reject(new RpcReplyError(RPC_METHOD_NOT_FOUND, `Unsupported request: ${method}`))
