import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'

import type { GatewayServer } from './gateway'

/** Вызов коннектора процессом, чьё слово «человек разрешил» не в счёт. */
export type GuardedCall = {
  server: string
  tool: string
  args: Record<string, unknown>
  signal: AbortSignal
}

/** Пустить ли вызов: run выполняет его с этим входом, отказ - ответом с ошибкой для модели. */
export type ToolGuard = (
  call: GuardedCall,
  run: (args: Record<string, unknown>) => Promise<CallToolResult>,
) => Promise<CallToolResult>

/**
 * Сервер коннектора для процесса на чужом компьютере (ADR 0309): вопрос человеку решает не его CLI, а IDE,
 * у которой стоят коннекторы.
 */
export const guardedServer = (
  server: GatewayServer,
  name: string,
  guard: ToolGuard,
): GatewayServer => ({
  instructions: () => server.instructions(),
  tools: () => server.tools(),
  call: (tool, asked, signal) =>
    guard({ server: name, tool, args: asked, signal }, (args) => server.call(tool, args, signal)),
})
