import { scrubResult } from '../../secrets/secret-scrub'
import type { GatewayServer } from './gateway'

/**
 * Сервер, ответы которого проверяются на значения секретов хранилища (ADR 0168), прежде чем
 * уйти модели: любой коннектор, свой или чужой. Маска пустая (хранилища нет или секретов нет) -
 * ответ уходит как есть.
 */
export const scrubbedServer = (
  server: GatewayServer,
  pattern: () => RegExp | null,
): GatewayServer => ({
  instructions: () => server.instructions(),
  tools: () => server.tools(),
  call: async (name, args, signal) => scrubResult(await server.call(name, args, signal), pattern()),
})
