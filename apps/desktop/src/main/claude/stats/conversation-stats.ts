import type { StatsCollector } from './stats-collector'

/** Что разговоры сообщают статистике сами: живой поток CLI и сообщения человека. */
export type ConversationStats = Pick<StatsCollector, 'message' | 'prompt'>

let sink: ConversationStats | null = null

/**
 * Узкий хук разговоров в статистику - одно место на IDE, как фокус панели (panel-focus.ts):
 * сборщик один на машину. Подключает StatsService.attach; нет его (тесты разговора) - не
 * считается ничего.
 */
export const setConversationStats = (stats: ConversationStats | null): void => {
  sink = stats
}

/** Сборщик для строки потока (process-router) и сообщения человека (user-message). */
export const conversationStats = (): ConversationStats | null => sink
