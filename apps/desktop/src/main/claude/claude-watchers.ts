import type { RequestResponse } from '@shared/claude'
import type { FeedPatch } from '@shared/claude-feed'

import type { CliMessage } from './cli/cli-messages'

/**
 * Слушатель разговоров снаружи панели - удалённый доступ (main/remote): сырые строки
 * CLI (телефонный клиент ACC собирает ленту из них сам), патчи ленты (сообщения
 * человека), смена состояния и ответы на вопросы через дверь окна. Только смотрит:
 * менять разговоры он ходит через публичные методы ClaudeService. Список живёт у двери
 * действий (`claude.actions.watchers`); строки CLI и ответы отдаёт сам сервис, патчи
 * ленты и смену состояния - main/index.ts вместе с рассылкой окну.
 */
export type ClaudeWatcher = {
  onCliMessage?: (conversationId: string, message: CliMessage) => void
  onFeedPatch?: (patch: FeedPatch) => void
  onChange?: () => void
  onRespond?: (conversationId: string, requestId: string, response: RequestResponse) => void
  /** Разговор обрезан откатом до сообщения messageId (с ним и всё после ушло). */
  onRewound?: (conversationId: string, messageId: string) => void
}

/** Список слушателей; сбой одного не мешает ни другим, ни самому разговору. */
export class ClaudeWatchers {
  private readonly list = new Set<ClaudeWatcher>()

  /** Подписаться; возвращает отписку. */
  add(watcher: ClaudeWatcher): () => void {
    this.list.add(watcher)

    return () => this.list.delete(watcher)
  }

  cliMessage(conversationId: string, message: CliMessage): void {
    this.each((watcher) => watcher.onCliMessage?.(conversationId, message))
  }

  feed(patch: FeedPatch): void {
    this.each((watcher) => watcher.onFeedPatch?.(patch))
  }

  changed(): void {
    this.each((watcher) => watcher.onChange?.())
  }

  responded(conversationId: string, requestId: string, response: RequestResponse): void {
    this.each((watcher) => watcher.onRespond?.(conversationId, requestId, response))
  }

  rewound(conversationId: string, messageId: string): void {
    this.each((watcher) => watcher.onRewound?.(conversationId, messageId))
  }

  private each(call: (watcher: ClaudeWatcher) => void) {
    for (const watcher of this.list) {
      try {
        call(watcher)
      } catch (error) {
        console.warn('[claude] слушатель разговоров упал:', error)
      }
    }
  }
}
