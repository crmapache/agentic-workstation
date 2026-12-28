import type { FeedPatch } from '@shared/conversation-feed'

import { hasCompacted } from '../agents/feed/feed-compacted'

type Listener = (conversationId: string) => void

/**
 * Что браузеру надо знать о разговорах сверх вызовов инструментов; говорит ide-features, слушает
 * BrowserAgent.
 *
 * Разговор, который сейчас идёт голосом (ADR 0104, 0273). В звонке ход - одна реплика, и вкладка,
 * закрытая с её концом, пропадала бы между «открой» и «что там ниже»: пока звонок идёт, вкладки
 * агента ждут, а закрываются с концом звонка.
 *
 * Сжатая история (ADR 0301): снимка страницы, от которого считалась разница, модель больше не видит.
 */
export class LiveTalk {
  private current: string | null = null
  private readonly listeners = new Set<Listener>()
  private readonly compactListeners = new Set<Listener>()

  isTalking(conversationId: string): boolean {
    return this.current === conversationId
  }

  /** Звонок начался, поменялся или кончился (null). */
  changed(conversationId: string | null): void {
    const before = this.current

    this.current = conversationId

    if (before === null || before === conversationId) return

    for (const listener of this.listeners) listener(before)
  }

  /** Звонок разговора кончился. */
  onEnded(listener: Listener): () => void {
    this.listeners.add(listener)

    return () => this.listeners.delete(listener)
  }

  /** Лента разговора любого провайдера поменялась: из неё видно, что историю сжали. */
  heard(patch: Pick<FeedPatch, 'conversationId' | 'upserts'>): void {
    if (!hasCompacted(patch)) return

    for (const listener of this.compactListeners) listener(patch.conversationId)
  }

  /** Провайдер сжал историю разговора. */
  onCompacted(listener: Listener): () => void {
    this.compactListeners.add(listener)

    return () => this.compactListeners.delete(listener)
  }
}
