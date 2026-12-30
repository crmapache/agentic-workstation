import type { LiveView, LivePicture } from '@agentic-workstation/live-view/view'

import type { LiveTimer, LiveWatcher, LiveSourcePort } from './live-view.types'

/**
 * Сколько стоит последний кадр, когда ИИ отошёл от браузера или экрана. Короткая мысль и команда
 * между шагами окошко не убирают, а долгая другая работа (пишет код) не держит место в чате.
 */
export const RESTING_MS = 45_000

/**
 * Один смотрящий за одним разговором (ADR 0310): выбирает, откуда сейчас картинка, и говорит, что
 * в окошке. Окошко встаёт только с первым кадром: пустая рамка (Chrome не ответил, расширение
 * старое, нет разрешения на экран) хуже её отсутствия.
 */
export class LiveWatch {
  private opened: { port: LiveSourcePort; close: () => void; hasPicture: boolean } | null = null
  private shown: LiveView | null = null
  private cancelRest: (() => void) | null = null

  constructor(
    readonly conversationId: string,
    private readonly watcher: LiveWatcher,
    private readonly ports: readonly LiveSourcePort[],
    /** Работает ли разговор: ход кончился - окошка нет. */
    private readonly isWorking: (conversationId: string) => boolean,
    private readonly timer: LiveTimer,
  ) {}

  /** Свериться с источниками: у разговора что-то поменялось. */
  update(): void {
    const port = this.pick()

    if (port !== (this.opened?.port ?? null)) this.switchTo(port)

    const look = port?.look(this.conversationId)

    if (port && look && this.opened?.hasPicture) {
      const { isPaused, title, host } = look

      this.show({ source: port.kind, state: isPaused ? 'paused' : 'live', title, host })
    } else this.rest()
  }

  close(): void {
    this.switchTo(null)
    this.stopResting()
  }

  /** Первый источник, где разговор сейчас работает: экран главнее вкладки. */
  private pick(): LiveSourcePort | null {
    return this.ports.find((port) => port.look(this.conversationId) !== null) ?? null
  }

  private switchTo(port: LiveSourcePort | null): void {
    this.opened?.close()
    this.opened = null

    if (!port) return

    const opened = { port, close: () => undefined as void, hasPicture: false }

    this.opened = opened
    opened.close = port.open(this.conversationId, this.watcher.wish, (picture) => {
      if (this.opened === opened) this.take(picture)
    })
  }

  private take(picture: LivePicture): void {
    if (!this.opened) return

    // Подпись - раньше кадра: окошко встаёт сразу с ней.
    if (!this.opened.hasPicture && picture.jpeg) {
      this.opened.hasPicture = true
      this.update()
    }

    if (this.opened?.hasPicture) this.watcher.picture(picture)
  }

  /** Картинки сейчас нет: последний кадр постоит, пока разговор работает, и уйдёт. */
  private rest(): void {
    if (!this.shown) return
    if (!this.isWorking(this.conversationId)) return this.show(null)
    if (this.shown.state === 'resting') return

    this.show({ ...this.shown, state: 'resting' })
    this.cancelRest = this.timer(() => this.show(null), RESTING_MS)
  }

  private stopResting(): void {
    this.cancelRest?.()
    this.cancelRest = null
  }

  private show(view: LiveView | null): void {
    if (view?.state !== 'resting') this.stopResting()
    if (JSON.stringify(view) === JSON.stringify(this.shown)) return

    this.shown = view
    this.watcher.view(view)
  }
}
