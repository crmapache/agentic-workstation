import type { LiveTalk } from './live-talk'
import type { TabRest } from './tab-rest'

/**
 * Конец хода (ADR 0273): вкладки, которые агент открыл и не оставил человеку, закрываются - finish
 * модель зовёт не всегда. С остальных уходят курсор, рамка и плашка отладчика. В звонке ход - одна
 * реплика: вкладки ждут его конца.
 */
export class TurnEnd {
  /** Разговоры, чей ход кончился посреди звонка: вкладки закроются с его концом. */
  private readonly afterTalk = new Set<string>()

  constructor(
    private readonly rest: TabRest,
    private readonly talk: LiveTalk | undefined,
  ) {}

  /** Слушать конец звонков; ответ - отписаться. */
  listen(): () => void {
    return (
      this.talk?.onEnded((conversationId) => {
        if (this.afterTalk.delete(conversationId)) this.rest.idle(conversationId, 'close')
      }) ?? (() => undefined)
    )
  }

  ended(conversationId: string): void {
    const isTalking = this.talk?.isTalking(conversationId) ?? false

    if (isTalking) this.afterTalk.add(conversationId)

    this.rest.idle(conversationId, isTalking ? 'rest' : 'close')
  }

  /** Разговор снова работает в браузере, или его сессия кончилась иначе. */
  forget(sessionId: string): void {
    this.afterTalk.delete(sessionId)
  }
}
