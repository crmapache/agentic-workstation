import type { NativeImage } from 'electron'

import type { LivePicture, LivePointer } from '@agentic-workstation/live-view/view'

import type { LiveLook, LiveWish, LiveTimer, LiveSourcePort } from '../live-view/live-view.types'
import { liveTimer } from '../live-view/live-view.types'
import type { Display } from './computer-geometry'
import type { Point } from './computer.types'

/** Качество JPEG живой картинки: подписи окон ещё читаются, а кадр вдвое легче, чем на 75. */
const LIVE_QUALITY = 55

/** Стрелка едет между кадрами: её место - не реже этого. */
export const POINTER_MS = 100

/**
 * Рука ИИ и сама снимает экран - ждёт, пока он успокоится. Свой снимок - только когда она молчит
 * дольше этого: два захвата разом тормозили бы друг друга.
 */
export const OWN_GRAB_MS = 220

/** Что живой картинке нужно от снимка: тест обходится без Electron. */
export type ScreenImage = Pick<NativeImage, 'getSize' | 'toBitmap' | 'toJPEG'> & {
  resize: (options: { width: number; quality: 'good' }) => ScreenImage
}

export type ComputerLivePort = {
  /** Чья работа занимает экран (капсула на виду) и действует ли рука; экран свободен - null. */
  holder: () => { key: string; isActing: boolean } | null
  /** Стрелка ИИ на экране; её не видно - null. */
  pointer: () => { at: Point; presses: number } | null
  /** Дисплей, на котором рука работает. */
  display: () => Display
  /**
   * Снять дисплей сейчас, без капсулы и стрелки; снимок приходит через onGrab. Нет - система не умеет
   * убрать накладные окна из захвата (старый Windows 10), и капсула мигала бы: хватит снимков руки.
   */
  grab: ((display: Display) => Promise<unknown>) | null
  /** Каждый снимок экрана - руки и свой. */
  onGrab: (listener: (display: Display, image: ScreenImage) => void) => () => void
}

type Taker = { wish: LiveWish; take: (picture: LivePicture) => void }

/**
 * Живая картинка экрана, пока ИИ на нём действует (ADR 0310). Снимков руки хватает почти всегда,
 * между ними экран снимается сам. Экран у человека - пауза, вопрос, ИИ задумался - кадров нет:
 * что делает человек, в окошко и в запись не идёт. Стрелка ИИ в захват не попадает и едет рядом с
 * кадром числами.
 */
export class ComputerLive implements LiveSourcePort {
  readonly kind = 'computer'
  private readonly takers = new Map<Taker, string>()
  private readonly listeners = new Set<(conversationId: string) => void>()
  private readonly timer: LiveTimer
  private readonly now: () => number
  private stopWork: (() => void) | null = null
  /** Чей экран показывали последним: отпустил - ему скажут, что картинки больше нет. */
  private lastKey: string | null = null
  private grabbedAt = Number.NEGATIVE_INFINITY
  private isGrabbing = false
  private tookAt = Number.NEGATIVE_INFINITY
  private pixels: Buffer | null = null
  private pointed = ''

  constructor(
    private readonly port: ComputerLivePort,
    { timer = liveTimer, now = Date.now }: { timer?: LiveTimer; now?: () => number } = {},
  ) {
    this.timer = timer
    this.now = now
  }

  onChange(listener: (conversationId: string) => void): () => void {
    this.listeners.add(listener)

    return () => this.listeners.delete(listener)
  }

  look(conversationId: string): LiveLook | null {
    const holder = this.port.holder()

    return holder?.key === conversationId
      ? { isPaused: !holder.isActing, title: '', host: '' }
      : null
  }

  open(conversationId: string, wish: LiveWish, take: Taker['take']): () => void {
    const taker = { wish, take }

    this.takers.set(taker, conversationId)
    // Новому смотрящему нужен полный кадр, а не «картинка та же».
    this.forget()
    this.work()

    return () => {
      this.takers.delete(taker)
      this.work()
    }
  }

  /** Экран заняли, отпустили, поставили на паузу: стол компьютера поменялся. */
  sync(): void {
    const key = this.port.holder()?.key ?? null
    const changed = new Set([this.lastKey, key])

    this.lastKey = key
    this.work()

    for (const conversationId of changed) {
      if (conversationId !== null) for (const listener of this.listeners) listener(conversationId)
    }
  }

  /** Кому сейчас показывать: рука действует, и на этот разговор смотрят. */
  private watching(): Taker[] {
    const holder = this.port.holder()

    return holder?.isActing
      ? [...this.takers].filter(([, id]) => id === holder.key).map(([taker]) => taker)
      : []
  }

  private work(): void {
    const isNeeded = this.watching().length > 0

    if (isNeeded === (this.stopWork !== null)) return

    if (!isNeeded) {
      this.stopWork?.()
      this.stopWork = null

      return
    }

    const offGrab = this.port.onGrab((display, image) => this.grabbed(display, image))
    let cancel: () => void = () => undefined
    const beat = () => {
      this.beat()
      cancel = this.timer(beat, POINTER_MS)
    }

    this.stopWork = () => {
      offGrab()
      cancel()
    }
    this.forget()
    beat()
  }

  private forget(): void {
    this.pixels = null
    this.pointed = ''
  }

  private beat(): void {
    const pointer = this.pointerOn(this.port.display())
    const pointed = JSON.stringify(pointer)

    if (this.pixels && pointed !== this.pointed) this.give({ jpeg: null, pointer }, pointed)

    if (!this.port.grab || this.isGrabbing || this.now() - this.grabbedAt < OWN_GRAB_MS) return

    this.isGrabbing = true
    // Нет разрешения или дисплей пропал - окошка не будет, рука скажет об этом модели сама.
    void this.port
      .grab(this.port.display())
      .catch(() => undefined)
      .finally(() => {
        this.isGrabbing = false
      })
  }

  /** Снимок экрана: чужой дисплей, слишком частый и такой же, как прошлый, - мимо. */
  private grabbed(display: Display, image: ScreenImage): void {
    const takers = this.watching()
    const now = this.now()

    if (!takers.length || display.id !== this.port.display().id) return

    this.grabbedAt = now

    if (now - this.tookAt < Math.min(...takers.map(({ wish }) => wish.gapMs()))) return

    const width = Math.max(...takers.map(({ wish }) => wish.width))
    const small = image.getSize().width > width ? image.resize({ width, quality: 'good' }) : image
    const pixels = small.toBitmap()

    if (this.pixels?.equals(pixels)) return

    const pointer = this.pointerOn(display)

    this.pixels = pixels
    this.tookAt = now
    this.give({ jpeg: small.toJPEG(LIVE_QUALITY), pointer }, JSON.stringify(pointer))
  }

  private give(picture: LivePicture, pointed: string): void {
    this.pointed = pointed

    for (const { take } of this.watching()) take(picture)
  }

  /** Стрелка ИИ долями дисплея; она на другом или её не видно - null. */
  private pointerOn({ bounds }: Display): LivePointer | null {
    const pointer = this.port.pointer()

    if (!pointer) return null

    const x = (pointer.at.x - bounds.x) / bounds.width
    const y = (pointer.at.y - bounds.y) / bounds.height

    return x >= 0 && x <= 1 && y >= 0 && y <= 1 ? { x, y, presses: pointer.presses } : null
  }
}
