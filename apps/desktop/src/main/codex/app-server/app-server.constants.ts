/** Сколько ждать ответа на запрос app-server: дольше - сервер завис, ход не должен висеть вечно. */
export const REQUEST_TIMEOUT_MS = 30_000

/** Рукопожатие дольше обычного запроса: первый запуск Codex читает конфиг и MCP. */
export const HANDSHAKE_TIMEOUT_MS = 60_000
