import { mkdirSync, createWriteStream } from 'node:fs'
import type { WriteStream } from 'node:fs'
import { dirname } from 'node:path'
import { finished } from 'node:stream/promises'

import type { TrackMap } from '@agentic-workstation/live-view/track'
import { TrackWriter } from '@agentic-workstation/live-view/track-writer'
import type { LiveView, LiveSource, LivePicture } from '@agentic-workstation/live-view/view'

import type { LiveTimer, LiveWatcher } from '../live-view/live-view.types'
import { ShotBudget } from '../live-view/shot-budget'

/** Одна запись - не больше этого: около двух часов непрерывной работы (ADR 0316). */
export const RECORDING_MAX_BYTES = 1200 * 1024 * 1024

/** Короче этого - не запись: страницу открыли и прочли. */
const SHORTEST_MS = 1000

/** Ширина кадра: окно записи - почти во всю IDE, и мелкий текст страницы там читается (ADR 0316). */
export const RECORDING_WIDTH = 1680

/** Темп кадров в файл: путь мыши - плавно, видео и реклама на странице - два кадра в секунду. */
const PACE = { burst: 16, perSecond: 2, fastGapMs: 120 }

/** Что вышло из записи: файл дописан, карта готова. */
export type Recorded = {
  map: TrackMap
  poster: readonly [from: number, to: number]
  sources: LiveSource[]
  title: string
  host: string
}

/**
 * Запись одного хода (ADR 0311): смотрит на разговор, как окно, и пишет кадры в файл. Файл заводится с
 * первым кадром. Кадры - в пределах запаса (ShotBudget), но последний вид страницы не теряется
 * никогда: лишний кадр ждёт своего места, а не выбрасывается.
 */
export class RecordingSession {
  readonly watcher: LiveWatcher
  private readonly budget: ShotBudget
  private readonly writer: TrackWriter
  private readonly sources = new Set<LiveSource>()
  private page = { title: '', host: '' }
  private stream: WriteStream | null = null
  private pending: LivePicture | null = null
  private cancelFlush: (() => void) | null = null
  private bytes = 0
  private isBroken = false

  constructor(
    path: string,
    private readonly timer: LiveTimer,
    /** Ужать кадр до ширины записи: окошко, открытое крупно, просит у источника больше. */
    private readonly shrink: (jpeg: Uint8Array) => Uint8Array,
    private readonly now: () => number = Date.now,
  ) {
    this.budget = new ShotBudget(PACE, now)
    this.writer = new TrackWriter((chunk) => {
      this.stream ??= this.openStream(path)
      this.bytes += chunk.length
      this.stream.write(chunk)
    })
    this.watcher = {
      wish: { width: RECORDING_WIDTH, gapMs: () => this.budget.gapMs() },
      view: (view) => this.viewed(view),
      picture: (picture) => this.took(picture),
    }
  }

  /** Дописать и закрыть файл; кино не вышло - null. */
  async finish(): Promise<Recorded | null> {
    this.flush()

    const { stream, writer } = this

    if (!stream) return null

    stream.end()
    await finished(stream).catch(() => undefined)

    const map = writer.map()
    const { poster } = writer

    if (this.isBroken || !poster || writer.shots < 2 || map.durationMs < SHORTEST_MS) return null

    return { map, poster, sources: [...this.sources], ...this.page }
  }

  private openStream(path: string): WriteStream {
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 })

    const stream = createWriteStream(path, { mode: 0o600 })

    stream.on('error', (error) => {
      this.isBroken = true
      console.warn('[recordings] запись не пишется', error)
    })

    return stream
  }

  private viewed(view: LiveView | null): void {
    if (view?.state !== 'live') return

    const { source, title, host } = view

    this.sources.add(source)
    if (source === 'browser' && (title || host)) this.page = { title, host }
    this.writer.captioned({ source, title, host })
  }

  private took(picture: LivePicture): void {
    if (this.isBroken || this.bytes > RECORDING_MAX_BYTES) return

    if (!picture.jpeg) {
      if (this.pending) this.pending = { ...this.pending, pointer: picture.pointer }
      else this.writer.picture(picture, this.now())

      return
    }

    this.pending = picture

    const wait = this.budget.wait()

    if (wait === 0) return this.flush()

    this.cancelFlush ??= this.timer(() => this.flush(), wait)
  }

  private flush(): void {
    this.cancelFlush?.()
    this.cancelFlush = null

    if (!this.pending) return

    this.budget.take()
    const { jpeg, pointer } = this.pending

    this.writer.picture({ jpeg: jpeg && this.shrink(jpeg), pointer }, this.now())
    this.pending = null
  }
}
