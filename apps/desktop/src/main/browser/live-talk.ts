/**
 * Разговор, который сейчас идёт голосом (ADR 0104, 0273). В звонке ход - одна реплика, и вкладка,
 * закрытая с её концом, пропадала бы между «открой» и «что там ниже»: пока звонок идёт, вкладки
 * агента ждут, а закрываются с концом звонка. Говорит о звонке ide-features, слушает BrowserAgent.
 */
export class LiveTalk {
  private current: string | null = null
  private readonly listeners = new Set<(conversationId: string) => void>()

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
  onEnded(listener: (conversationId: string) => void): () => void {
    this.listeners.add(listener)

    return () => this.listeners.delete(listener)
  }
}
