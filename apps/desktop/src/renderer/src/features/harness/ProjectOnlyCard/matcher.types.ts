/** Место в разбираемом условии: разбор идёт слева направо одним проходом. */
export type MatcherCursor = { text: string; at: number }

/** Инструменты условия: сервер MCP и его инструменты (пусто - все) или имена без сервера. */
export type MatcherGroup = { server: string | null; names: string[] }
