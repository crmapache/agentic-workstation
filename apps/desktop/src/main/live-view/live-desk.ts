import type { LiveTimer, LiveWatcher, LiveSourcePort } from './live-view.types'
import { liveTimer } from './live-view.types'
import { LiveWatch } from './live-watch'

/**
 * Живая картинка работы ИИ (ADR 0310): кто на какой разговор смотрит и откуда ему кадры. Смотрят
 * окно IDE, телефон и запись; никто не смотрит - источники молчат.
 */
export class LiveDesk {
  private readonly watches = new Set<LiveWatch>()

  constructor(
    /** Источники по старшинству: первый, где разговор работает, и показывается. */
    private readonly ports: readonly LiveSourcePort[],
    private readonly isWorking: (conversationId: string) => boolean,
    private readonly timer: LiveTimer = liveTimer,
  ) {
    for (const port of ports) port.onChange((conversationId) => this.changed(conversationId))
  }

  /** Смотреть разговор; ответ - перестать. */
  watch(conversationId: string, watcher: LiveWatcher): () => void {
    const watch = new LiveWatch(conversationId, watcher, this.ports, this.isWorking, this.timer)

    this.watches.add(watch)
    watch.update()

    return () => {
      this.watches.delete(watch)
      watch.close()
    }
  }

  /** Разговоры панелей поменялись: ход кончился - окошко уходит. */
  conversationsChanged(): void {
    for (const watch of [...this.watches]) watch.update()
  }

  private changed(conversationId: string): void {
    for (const watch of [...this.watches]) {
      if (watch.conversationId === conversationId) watch.update()
    }
  }
}
