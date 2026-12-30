import type { LivePicture } from './view'

/**
 * Кадры одному экрану: помнит последний полный, и экран, вставший позже кадра, сразу его получает.
 * Страница может стоять минутами, и следующего кадра ждать было бы нечего.
 */
export class PictureFeed {
  private last: LivePicture | null = null
  private readonly listeners = new Set<(picture: LivePicture) => void>()

  push(picture: LivePicture): void {
    this.last = { jpeg: picture.jpeg ?? this.last?.jpeg ?? null, pointer: picture.pointer }

    for (const listener of this.listeners) listener(picture)
  }

  readonly subscribe = (listener: (picture: LivePicture) => void): (() => void) => {
    this.listeners.add(listener)

    if (this.last?.jpeg) listener(this.last)

    return () => this.listeners.delete(listener)
  }
}
