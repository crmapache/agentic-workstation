import { createServer } from 'node:http'
import type { ServerResponse, IncomingMessage, Server as HttpServer } from 'node:http'
import type { AddressInfo } from 'node:net'

import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js'
import type { Tool, CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'

import { portableTools } from './tool-schema'

/**
 * Что шлюз знает об одном сервере: пояснение для модели, инструменты и их вызов. signal -
 * провайдер ушёл, не дождавшись ответа (ход остановлен): вызов можно отменить у сервиса.
 */
export type GatewayServer = {
  instructions: () => string
  tools: () => Promise<Tool[]>
  call: (
    name: string,
    args: Record<string, unknown>,
    signal: AbortSignal,
  ) => Promise<CallToolResult>
}

/** Кого шлюз пускает и что ему показывает (gateway-host.ts). */
export type GatewayAccess<Launch> = {
  /** Процесс провайдера по ключу из Authorization; чужой ключ - null. */
  authorize: (token: string) => Launch | null
  /** Сервер по имени для этого процесса: не виден в его проекте - null. */
  resolve: (serverName: string, launch: Launch) => GatewayServer | null
}

const BEARER = /^Bearer (\S+)$/

/** Host запроса, который пришёл на этот компьютер по его адресу, а не по чужому имени. */
const LOOPBACK_HOST = /^(127\.0\.0\.1|localhost)(:\d{1,5})?$/

const SERVER_PATH = /^\/mcp\/([a-z0-9-]+)$/

/** Имя сервера из адреса запроса; адрес не разбирается или путь не тот - null. */
const serverNameOf = (url: string | undefined): string | null => {
  try {
    return SERVER_PATH.exec(new URL(url ?? '/', 'http://127.0.0.1').pathname)?.[1] ?? null
  } catch {
    return null
  }
}

/**
 * Локальный MCP-шлюз IDE (ADR 0028, 0029): каждый коннектор - сервер по адресу
 * /mcp/<имя>. Слушает только 127.0.0.1 на порту от системы, пускает только с ключом,
 * выданным процессу провайдера, и только с Host этого компьютера: страница в браузере, которая
 * угадала порт, через DNS rebinding до него не дотянется. Без сессий: каждый запрос - свой
 * сервер SDK, поэтому инструменты и пояснение всегда свежие.
 */
export class ConnectorGateway<Launch> {
  private http: HttpServer | null = null
  private port = 0

  constructor(
    private readonly access: GatewayAccess<Launch>,
    private readonly version: string,
    /**
     * Порт; 0 - от системы (шлюз процессов разговоров). Постоянный - у входа снаружи (ADR 0090):
     * его адрес человек вписывает в чужой клиент один раз.
     */
    private readonly fixedPort = 0,
  ) {}

  async start(): Promise<void> {
    // Ни один запрос не должен уронить главный процесс: что бы ни случилось внутри, ответ
    // уходит, а не повисает необработанным отказом.
    const http = createServer((request, response) => {
      this.handle(request, response).catch((error: unknown) => {
        console.warn('[connectors] шлюз не ответил', error)

        if (!response.headersSent) response.writeHead(500)

        response.end()
      })
    })

    await new Promise<void>((resolve, reject) => {
      http.once('error', reject)
      http.listen(this.fixedPort, '127.0.0.1', () => {
        http.off('error', reject)
        resolve()
      })
    })
    this.http = http
    this.port = (http.address() as AddressInfo).port
  }

  get isRunning(): boolean {
    return this.http !== null
  }

  /** Адрес сервера коннектора; шлюз не поднят - null. */
  urlOf(serverName: string): string | null {
    return this.http ? `http://127.0.0.1:${this.port}/mcp/${serverName}` : null
  }

  async stop(): Promise<void> {
    const http = this.http

    this.http = null

    if (!http) return

    const closed = new Promise((resolve) => http.close(resolve))

    // Открытые ответы рвутся сразу: клиент снаружи IDE (ADR 0090) жив и ждал бы долгий вызов,
    // а выход из IDE ждать его не должен. Клиенты-процессы разговоров к этому моменту уже погашены.
    http.closeAllConnections()
    await closed
  }

  /**
   * Сначала Host и ключ, потом разбор адреса: кривую строку запроса прислать может кто
   * угодно на этой машине, и до ключа она ничего не должна задевать.
   */
  private async handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    // localhost - тоже этот адрес: так его пишут в чужом клиенте. Чужое имя (DNS rebinding) - нет.
    // Порт не сверяется: агент на общем аккаунте (ADR 0309) приходит туннелем, и в Host у него порт
    // туннеля на компьютере хозяина. Страницу из браузера выдаёт имя, а не порт.
    if (!LOOPBACK_HOST.test(request.headers.host ?? '')) {
      response.writeHead(403).end()

      return
    }

    const token = BEARER.exec(request.headers.authorization ?? '')?.[1]
    const launch = token ? this.access.authorize(token) : null

    if (launch === null) {
      response.writeHead(401).end()

      return
    }

    const name = serverNameOf(request.url)
    const server = name ? this.access.resolve(name, launch) : null

    if (!name || !server) {
      response.writeHead(404).end()

      return
    }

    // Без сессий потока событий от сервера нет: GET и DELETE не нужны (спецификация MCP
    // разрешает ответить 405).
    if (request.method !== 'POST') {
      response.writeHead(405, { Allow: 'POST' }).end()

      return
    }

    await this.serve(name, server, request, response).catch((error: unknown) => {
      console.warn('[connectors] шлюз не ответил серверу', name, error)

      if (!response.headersSent) response.writeHead(500).end()
    })
  }

  private async serve(
    name: string,
    target: GatewayServer,
    request: IncomingMessage,
    response: ServerResponse,
  ): Promise<void> {
    // Низкоуровневый Server, а не McpServer: инструменты приходят готовыми JSON Schema от
    // Notion или Slack и отдаются как есть, без описания на zod. SDK оставляет Server
    // как раз для такого (пометка deprecated - про обычные серверы).
    const server = new Server(
      { name, version: this.version },
      { capabilities: { tools: {} }, instructions: target.instructions() },
    )
    // Без генератора id сессий транспорт работает без сессий: каждый запрос сам по себе.
    // Ответ - потоком событий, а не одним JSON: пока инструмент работает (минуты ожидания в
    // Playwright), поток шлёт отметки «жив», и клиент не обрывает ответ по тайм-ауту.
    const transport = new StreamableHTTPServerTransport()

    server.setRequestHandler(ListToolsRequestSchema, async () => ({
      tools: portableTools(await target.tools()),
    }))
    server.setRequestHandler(CallToolRequestSchema, (call, extra) =>
      target.call(call.params.name, call.params.arguments ?? {}, extra.signal),
    )
    response.on('close', () => {
      void transport.close()
      void server.close()
    })
    await server.connect(transport)
    await transport.handleRequest(request, response)
  }
}
