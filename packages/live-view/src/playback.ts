import { segmentAt, decodeRows, segmentRange } from './track'
import type { TrackMap, TrackRow } from './track'
import type { LiveCaption, LivePicture, LivePointer } from './view'

/** Сколько отрезков держать впереди: связь с телефоном проваливается, а запись не должна вставать. */
const AHEAD = 3
/** И сколько позади: назад перематывают недалеко, а отрезок с кадрами - сотни килобайт. */
const BEHIND = 1

export type PlaybackState = {
  /** Где сейчас, мс от начала. */
  at: number
  isPlaying: boolean
  /** Кадров ещё нет: отрезок едет. */
  isLoading: boolean
  /** Прочесть не вышло: файла больше нет, связь оборвалась. */
  isFailed: boolean
}

export type PlaybackSink = {
  picture: (picture: LivePicture) => void
  caption: (caption: LiveCaption) => void
  changed: (state: PlaybackState) => void
}

/** Часы и кадры: в окне - requestAnimationFrame, в тестах - свои. */
export type PlaybackClock = {
  now: () => number
  /** Позвать на следующем кадре; ответ - отменить. */
  next: (run: () => void) => () => void
}

/**
 * Проигрыватель записи (ADR 0310): отрезки читает по мере просмотра - файл остаётся у компьютера, а
 * телефону едет только то, что смотрят. Нет отрезка - часы стоят, а не бегут вперёд без картинки.
 */
export class Playback {
  private readonly rows = new Map<number, TrackRow[]>()
  private readonly loading = new Set<number>()
  private state: PlaybackState = { at: 0, isPlaying: false, isLoading: true, isFailed: false }
  /** Отрезок и строка, до которой показано. */
  private segment = 0
  private row = 0
  private tickedAt = 0
  private cancel: (() => void) | null = null
  private isClosed = false

  constructor(
    private readonly map: TrackMap,
    private readonly read: (from: number, to: number) => Promise<Uint8Array>,
    private readonly sink: PlaybackSink,
    private readonly clock: PlaybackClock,
  ) {}

  play(): void {
    if (this.state.isPlaying || this.isClosed) return

    // Досмотрено до конца - сначала.
    if (this.state.at >= this.map.durationMs) this.jump(0)

    this.tickedAt = this.clock.now()
    this.move({ isPlaying: true, isFailed: false })
    this.load()
    this.cancel = this.clock.next(this.tick)
  }

  pause(): void {
    this.cancel?.()
    this.cancel = null
    this.move({ isPlaying: false })
  }

  /** Показать момент; играет - дальше с него. */
  seek(at: number): void {
    this.jump(Math.min(Math.max(at, 0), this.map.durationMs))
    this.move({ isFailed: false })
    this.load()
    this.show()
  }

  close(): void {
    this.isClosed = true
    this.cancel?.()
    this.rows.clear()
  }

  private jump(at: number): void {
    this.segment = segmentAt(this.map.segments, at)
    this.row = 0
    this.move({ at, isLoading: !this.rows.has(this.segment) })
  }

  private readonly tick = (): void => {
    const now = this.clock.now()
    const passed = now - this.tickedAt

    this.tickedAt = now
    this.cancel = null

    if (!this.state.isPlaying || this.isClosed) return

    if (this.rows.has(this.segment)) {
      this.state = {
        ...this.state,
        at: Math.min(this.state.at + passed, this.map.durationMs),
        isLoading: false,
      }
      this.show()
    }

    this.sink.changed(this.state)

    if (this.state.at >= this.map.durationMs) return this.pause()

    this.cancel = this.clock.next(this.tick)
  }

  /**
   * Довести картинку до нынешнего момента. Перемотка проходит много строк разом: рисуется только
   * последний кадр, а не все по дороге.
   */
  private show(): void {
    const { at } = this.state
    let jpeg: Uint8Array | null = null
    let pointer: LivePointer | null = null
    let caption: LiveCaption | null = null
    let isMoved = false

    for (;;) {
      const rows = this.rows.get(this.segment)

      if (!rows) break

      for (let row = rows[this.row]; row && row.at <= at; row = rows[this.row]) {
        if ('caption' in row) caption = row.caption
        else {
          jpeg = row.picture.jpeg ?? jpeg
          pointer = row.picture.pointer
          isMoved = true
        }

        this.row += 1
      }

      const next = this.map.segments[this.segment + 1]

      if (this.row < rows.length || !next || next[0] > at) break

      this.segment += 1
      this.row = 0
      this.load()
    }

    if (caption) this.sink.caption(caption)
    if (isMoved) this.sink.picture({ jpeg, pointer })

    this.move({ isLoading: !this.rows.has(this.segment) })
  }

  /** Попросить нынешний отрезок и несколько впереди, лишние позади - отпустить. */
  private load(): void {
    for (const index of this.rows.keys()) {
      if (index < this.segment - BEHIND || index > this.segment + AHEAD) this.rows.delete(index)
    }

    for (let index = this.segment; index <= this.segment + AHEAD; index += 1) {
      if (index >= this.map.segments.length || this.rows.has(index) || this.loading.has(index))
        continue

      this.loading.add(index)
      void this.read(...segmentRange(this.map, index))
        .then((bytes) => this.loaded(index, bytes))
        .catch(() => this.failed(index))
        .finally(() => this.loading.delete(index))
    }
  }

  private loaded(index: number, bytes: Uint8Array): void {
    if (this.isClosed) return

    this.rows.set(index, decodeRows(bytes))

    if (index === this.segment) this.show()
  }

  /** Не приехал отрезок, который нужен сейчас: стоим и говорим об этом; дальний - попросим снова. */
  private failed(index: number): void {
    if (this.isClosed || index !== this.segment) return

    this.cancel?.()
    this.cancel = null
    this.move({ isPlaying: false, isLoading: false, isFailed: true })
  }

  private move(change: Partial<PlaybackState>): void {
    this.state = { ...this.state, ...change }

    if (!this.isClosed) this.sink.changed(this.state)
  }
}
