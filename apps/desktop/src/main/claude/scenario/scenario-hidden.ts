/** Разговоры прогонов проекта: голова и карточки - их нет ни в истории, ни в поиске. */
export type HiddenConversations = (projectPath: string) => Promise<ReadonlySet<string>>

let source: HiddenConversations | null = null

/**
 * Узкий хук истории в сценарии - одно место на IDE, как conversation-stats.ts: книжку держит
 * сервис сценариев (store/hidden-book.ts), история и поиск только спрашивают. Нет сервиса
 * (тесты) - скрывать нечего.
 */
export const setHiddenConversations = (hidden: HiddenConversations | null): void => {
  source = hidden
}

export const hiddenConversations = (projectPath: string): Promise<ReadonlySet<string>> =>
  source ? source(projectPath).catch(() => new Set<string>()) : Promise.resolve(new Set<string>())
