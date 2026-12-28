import { toShot } from './computer-geometry'
import type { Seen } from './computer-seen'
import type { Point } from './computer.types'
import type { Frame } from './screen-settle'

/**
 * Что видел каждый разговор Computer Use: последний снимок (в его пикселях модель называет точки,
 * с ним сверяется экран, ADR 0129), его пиксели (ожидание по просьбе модели сверяет экран с ними,
 * ADR 0216) и брал ли разговор компьютер в нынешней работе (её конец возвращает человека к чату,
 * ADR 0130).
 */
export class ShotMemory {
  private readonly seen = new Map<string, Seen>()
  private readonly pixels = new Map<string, Frame>()
  private readonly used = new Set<string>()

  seenBy(key: string): Seen | undefined {
    return this.seen.get(key)
  }

  pixelsOf(key: string): Frame | undefined {
    return this.pixels.get(key)
  }

  /** Точки экрана - в пиксели последнего снимка; снимка нет или точка на другом дисплее - null. */
  toPixels(key: string, points: readonly Point[]): Point[] | null {
    const frame = this.seen.get(key)?.frame

    if (!frame) return null

    const pixels = points.map((point) => toShot(frame, point))

    return pixels.every((pixel) => pixel !== null) ? pixels : null
  }

  /** Модель получила снимок: он и есть то, что она видела. */
  remember(key: string, seen: Seen, pixels: Frame): void {
    this.seen.set(key, seen)
    this.pixels.set(key, pixels)
    this.used.add(key)
  }

  /** Работа разговора встала: брал ли он в ней компьютер. Отметка снимается. */
  takeUsed(key: string): boolean {
    return this.used.delete(key)
  }

  /**
   * Процесс разговора кончился: возвращать к чату некого, пиксели больше не сверять. Снимок
   * остаётся - по нему решается, трогал ли человек компьютер после него.
   */
  release(key: string): void {
    this.used.delete(key)
    this.pixels.delete(key)
  }

  /** Разговор закрыт: о нём ничего не нужно. */
  forget(key: string): void {
    this.seen.delete(key)
    this.release(key)
  }
}
