import type { CliMessage } from '../cli/cli-messages'
import { stringField } from '../cli/cli-messages'
import type { FeedStore } from '../../agents/feed/feed-store'

/**
 * Строки продолженного агента, который встал своей карточкой: модель продолжила его сообщением
 * (SendMessage), а прежней карточки в загруженной ленте нет - первый запуск выше страницы или до
 * перезапуска процесса. События задачи CLI шлёт под id вызова SendMessage, а строки самого
 * агента - под id вызова первого запуска (CLI 2.1.331, `__fixtures__/agent-progress.ndjson`),
 * которого лента не знает. Без связки журнал агента терялся, и карточка показывала одни имена
 * инструментов. Этот id называет только файл CLI рядом с транскриптом (`readAgentLaunch`):
 * разговор читает его и связывает здесь.
 */
export class AgentLines {
  /** id вызова первого запуска → id карточки. */
  private readonly parents = new Map<string, string>()
  /** task_id агентов, чьи строки ждут связки: первый запуск ещё не назван. */
  private readonly waiting = new Set<string>()

  constructor(private readonly store: FeedStore) {}

  /** Строки агента придут под неизвестным ленте id: разговору спросить его первый запуск. */
  wait(taskId: string): void {
    this.waiting.add(taskId)
  }

  /** Кого спросить на диске - один раз на продолжение. */
  takeWaiting(): string[] {
    const waiting = [...this.waiting]

    this.waiting.clear()

    return waiting
  }

  /** Строки первого запуска - в карточку: и уже пришедшие, и будущие. */
  link(launchId: string, cardId: string): void {
    if (!launchId || launchId === cardId) return

    this.parents.set(launchId, cardId)

    for (const item of this.store.items) {
      if (item.parentToolUseId === launchId) this.store.put({ ...item, parentToolUseId: cardId })
    }
  }

  /** Строка CLI: родитель - связанный первый запуск - заменён карточкой. */
  relink(message: CliMessage): CliMessage {
    const card = this.parents.get(stringField(message, 'parent_tool_use_id'))

    return card ? { ...message, parent_tool_use_id: card } : message
  }

  forget(): void {
    this.parents.clear()
    this.waiting.clear()
  }

  /** Лента обрезана (откат, /clear): связки ушедших карточек уходят с ними. */
  prune(): void {
    for (const [launchId, cardId] of this.parents) {
      if (!this.store.get(cardId)) this.parents.delete(launchId)
    }
  }
}
