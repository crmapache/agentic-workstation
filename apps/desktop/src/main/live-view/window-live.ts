import type { LivePictures } from '@shared/live-pictures'

import type { LiveView, LivePicture } from '@agentic-workstation/live-view/view'

import type { LiveDesk } from './live-desk'
import type { LiveTimer } from './live-view.types'
import { liveTimer } from './live-view.types'

/** Окно повторяет просьбу чаще этого; замолчало (перезагрузилось, упало) - кадры ему не нужны. */
export const WATCH_LEASE_MS = 45_000

/**
 * Каким кадр просит окно. Не чаще пятнадцати в секунду: движение мыши уже плавное, а страница с видео
 * не грузит IDE. Свёрнутому окошку кадр нужен, только чтобы узнать, что показывать есть что.
 */
const WISHES: Record<LivePictures, { width: number; gapMs: number }> = {
  none: { width: 320, gapMs: 2000 },
  small: { width: 1120, gapMs: 66 },
  wide: { width: 1680, gapMs: 66 },
}

type Watch = { pictures: LivePictures; release: () => void; cancelLease: () => void }

/** Живая картинка окну IDE (ADR 0310): какие разговоры оно сейчас показывает. */
export class WindowLive {
  private readonly watches = new Map<string, Watch>()

  constructor(
    private readonly desk: LiveDesk,
    private readonly send: {
      view: (conversationId: string, view: LiveView | null) => void
      picture: (conversationId: string, picture: LivePicture) => void
    },
    private readonly timer: LiveTimer = liveTimer,
  ) {}

  watch(conversationId: string, pictures: LivePictures): void {
    const known = this.watches.get(conversationId)
    const isSame = known?.pictures === pictures

    known?.cancelLease()

    // Старая просьба отпускается после новой: трансляция не гаснет между ними.
    const release = isSame ? known.release : this.open(conversationId, pictures)

    if (known && !isSame) known.release()

    this.watches.set(conversationId, {
      pictures,
      release,
      cancelLease: this.timer(() => this.unwatch(conversationId), WATCH_LEASE_MS),
    })
  }

  unwatch(conversationId: string): void {
    const watch = this.watches.get(conversationId)

    watch?.cancelLease()
    watch?.release()
    this.watches.delete(conversationId)
  }

  private open(conversationId: string, pictures: LivePictures): () => void {
    const { width, gapMs } = WISHES[pictures]

    return this.desk.watch(conversationId, {
      wish: { width, gapMs: () => gapMs },
      view: (view) => this.send.view(conversationId, view),
      picture: (picture) => {
        if (pictures !== 'none') this.send.picture(conversationId, picture)
      },
    })
  }
}
