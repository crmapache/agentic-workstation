import { FEED_FLUSH_MS } from '../conversation/conversation.constants'

/**
 * Пачки ленты окну: изменения копятся и уходят раз в пару кадров (FEED_FLUSH_MS), flush - сразу
 * (перед концом хода окно должно увидеть всё до итога). Что и как уходит, решает send ленты.
 */
export class FeedBatch {
  private timer: NodeJS.Timeout | null = null

  constructor(private readonly send: () => void) {}

  schedule(): void {
    this.timer ??= setTimeout(() => this.flush(), FEED_FLUSH_MS)
  }

  flush(): void {
    this.cancel()
    this.send()
  }

  /** Отложенная пачка не уйдёт: лента закрывается. */
  cancel(): void {
    if (this.timer) clearTimeout(this.timer)

    this.timer = null
  }
}
