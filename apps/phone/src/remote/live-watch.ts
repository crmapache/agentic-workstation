import { unpackPicture } from '@agentic-workstation/live-view/picture-bytes'
import type { LivePicture } from '@agentic-workstation/live-view/view'
import type { LiveMessage } from '@agentic-workstation/remote-protocol/agent-messages'
import type { LiveWire } from '@agentic-workstation/remote-protocol/live-wire-types'
import { PROTOCOL_VERSION } from '@agentic-workstation/remote-protocol/phone-messages'
import type { PictureFrame } from '@agentic-workstation/remote-protocol/picture-frame'

/** Что и на какой IDE смотрят и куда это отдать. */
export type LiveTarget = {
  agentId: string
  conversationId: string
  /** false - окошко свёрнуто: хватит подписи, кадров не надо. */
  pictures: boolean
  view: (view: LiveWire | null) => void
  picture: (picture: LivePicture) => void
}

/**
 * Живая картинка работы ИИ (ADR 0310) на стороне телефона: смотрит один разговор, новая просьба
 * заменяет прежнюю - то же правило, что у IDE. На каждый кадр - «показал»: по этим словам IDE держит
 * темп под сеть телефона. Линия вернулась - просьба уходит заново.
 */
export class LiveWatch {
  private target: LiveTarget | null = null

  constructor(private readonly send: (agentId: string, message: object) => void) {}

  /** Смотреть; ответ - перестать. */
  watch(target: LiveTarget): () => void {
    this.target = target
    this.ask()

    return () => {
      // Уже смотрят другое: прежняя просьба заменена, снимать нечего.
      if (this.target !== target) return

      this.target = null
      this.say(target.agentId, { act: 'stop' })
    }
  }

  /** Ключи с IDE новые: прежняя просьба ушла вместе с прежними. */
  opened(agentId: string): void {
    if (this.target?.agentId === agentId) this.ask()
  }

  told(agentId: string, { conversationId, view }: LiveMessage): void {
    const { target } = this

    if (target?.agentId === agentId && target.conversationId === conversationId) target.view(view)
  }

  shown(agentId: string, { n, picture }: PictureFrame): void {
    const { target } = this

    if (target?.agentId !== agentId) return

    const unpacked = unpackPicture(picture)

    this.say(agentId, { act: 'seen', n })
    if (unpacked) target.picture(unpacked)
  }

  private ask(): void {
    if (!this.target) return

    const { agentId, conversationId, pictures } = this.target

    this.say(agentId, { act: 'watch', conversationId, pictures })
  }

  private say(agentId: string, words: object): void {
    this.send(agentId, { p: PROTOCOL_VERSION, k: 'live', ...words })
  }
}
