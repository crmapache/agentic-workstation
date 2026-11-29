import type { ConversationCall } from '@shared/panel-prefs'
import type { SoundEvent } from '@shared/sounds'

import { strongestCall } from './call-priority'
import { CALL_SETTLE_MS } from './calls.constants'

/**
 * Поводы позвать человека по вкладкам: за короткий такт собираются, и вкладка зовёт
 * одним, самым важным (SOUND_PRIORITY). Зовёт каждым поводом: глушить выключенные в
 * Settings → Sounds - дело IDE (main/sounds), а телефон (Remote Control) слышит и их - ему
 * звонят не звуком стола. Звук играет окно, оно же решает, слышен ли он подряд за другим.
 */
export class ConversationCalls {
  /** Поводы вкладки за такт и когда пришёл первый из них - время зова. */
  private readonly gathered = new Map<string, { reasons: Set<SoundEvent>; at: number }>()
  /** Последний ключ повторяющегося повода по вкладке: лимит того же окна зовёт раз. */
  private readonly lastKeys = new Map<string, string>()
  private timer: NodeJS.Timeout | null = null

  constructor(
    private readonly emit: (call: ConversationCall) => void,
    private readonly now: () => number = Date.now,
  ) {}

  add(conversationId: string, reason: SoundEvent, key?: string): void {
    if (key !== undefined) {
      if (this.lastKeys.get(conversationId) === key) return

      this.lastKeys.set(conversationId, key)
    }

    const gathered = this.gathered.get(conversationId) ?? { reasons: new Set(), at: this.now() }

    gathered.reasons.add(reason)
    this.gathered.set(conversationId, gathered)
    this.timer ??= setTimeout(() => this.flush(), CALL_SETTLE_MS)
  }

  private flush() {
    this.timer = null

    for (const [conversationId, { reasons, at }] of this.gathered) {
      const reason = strongestCall(reasons)

      if (reason) this.emit({ conversationId, reason, at })
    }

    this.gathered.clear()
  }
}
