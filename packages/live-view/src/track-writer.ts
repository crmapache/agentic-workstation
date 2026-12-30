import { encodeRow } from './track'
import type { TrackMap, TrackRow, TrackSegment } from './track'
import type { LiveCaption, LivePicture } from './view'

/** Отрезок не короче этого: перемотка точнее не нужна, а подпись в начале каждого стоит места. */
export const SEGMENT_MS = 4_000

/**
 * Пауза длиннее в записи сжимается до этого: ИИ думает по десять секунд между шагами, и смотреть на
 * неподвижную страницу незачем.
 */
export const LONGEST_PAUSE_MS = 1_500

/**
 * Запись работы ИИ: кадры и подписи с временем, от которого убраны долгие паузы. Байты отдаёт тому,
 * кто пишет файл; карта отрезков и длина - map().
 */
export class TrackWriter {
  private readonly segments: TrackSegment[] = []
  private bytes = 0
  private at = 0
  private last: number | null = null
  private caption: LiveCaption | null = null
  private isCaptionNew = false
  private lastShot: [from: number, to: number] | null = null
  private count = 0

  constructor(private readonly write: (bytes: Uint8Array) => void) {}

  map(): TrackMap {
    return { durationMs: Math.round(this.at), bytes: this.bytes, segments: [...this.segments] }
  }

  /** Сколько полных кадров в записи: из одного кино не выйдет. */
  get shots(): number {
    return this.count
  }

  /** Место последнего полного кадра в файле - обложка записи; кадров нет - null. */
  get poster(): readonly [from: number, to: number] | null {
    return this.lastShot
  }

  /** Другая страница или экран: подпись встанет перед следующим кадром. */
  captioned(caption: LiveCaption): void {
    if (JSON.stringify(caption) === JSON.stringify(this.caption)) return

    this.caption = caption
    this.isCaptionNew = true
  }

  /** Кадр в момент now (часы смотрящего, мс). Стрелка без картинки до первого кадра - пропускается. */
  picture(picture: LivePicture, now: number): void {
    const start = this.segments.at(-1)

    if (!picture.jpeg && !start) return

    this.at += this.last === null ? 0 : Math.min(Math.max(0, now - this.last), LONGEST_PAUSE_MS)
    this.last = now

    if (picture.jpeg && (!start || this.at - start[0] >= SEGMENT_MS)) {
      this.segments.push([Math.round(this.at), this.bytes])
      this.isCaptionNew = this.caption !== null
    }

    if (this.isCaptionNew && this.caption) this.row({ at: this.at, caption: this.caption })
    this.isCaptionNew = false

    const from = this.bytes

    this.row({ at: this.at, picture })

    if (!picture.jpeg) return

    this.count += 1
    this.lastShot = [from, this.bytes]
  }

  private row(row: TrackRow): void {
    const bytes = encodeRow(row)

    this.bytes += bytes.length
    this.write(bytes)
  }
}
