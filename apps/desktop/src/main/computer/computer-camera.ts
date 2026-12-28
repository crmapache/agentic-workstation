import { scrollPlace } from '../browser/page-scroll-info'
import type { AxScroll } from './ax-scroll'
import { toShot } from './computer-geometry'
import type { Display } from './computer-geometry'
import { grabFrame, shootDisplay, shootSettled, orderedDisplays } from './computer-screen'
import type { Shot } from './computer-screen'
import type { Glance } from './computer-seen'
import type { Point } from './computer.types'
import type { Frame, SettleEnd, SettlePlan } from './screen-settle'

/** Начало подписи снимка в ответе: до неё - что сделано (кусок показа Walkthrough берёт эту часть). */
export const SHOT_CAPTION = 'Screenshot of display'

/** Что сверять со снимком потом (ADR 0129): окна, время ввода и счётчики стола до него. */
export type Mark = Glance & { pauses: number; letGos: number }

/**
 * Снимок и обстоятельства: что было на экране перед ним, менялся ли экран в ожидании и сколько
 * его ждали (end null - снят сразу).
 */
export type Look = {
  shot: Shot
  /** Пиксели снимка: с ними следующее ожидание сверит экран (что поменялось, пока модель думала). */
  pixels: Frame
  display: Display
  mark: Mark
  hasChanged: boolean
  end: SettleEnd | null
  ms: number
}

export type CameraPort = {
  /** Снять экран так, чтобы капсулы, стрелки ИИ и меток на снимке не было. */
  hiddenFromShot: <T>(shoot: () => Promise<T>) => Promise<T>
  /** Окна, время ввода и счётчики стола сейчас - читаются перед каждым кадром. */
  mark: () => Mark
}

const seconds = (ms: number) => (Math.round(ms / 100) / 10).toString()

/** Чем кончилось ожидание по просьбе модели: она узнаёт, что снимок пришёл раньше и почему. */
export const waitedNote = (look: Look, waitMs: number): string => {
  if (look.end === 'settled') {
    return `The screen changed and settled after ${seconds(look.ms)} s (you asked to wait up to ${seconds(waitMs)} s).`
  }

  return look.hasChanged
    ? `Waited ${seconds(waitMs)} s; the screen was still changing.`
    : `Waited ${seconds(waitMs)} s; nothing changed on the screen.`
}

/**
 * Строка о прокрутке под точкой экрана (ADR 0216): сколько списка выше и ниже видимого. Узнать
 * нечем (Windows, страница Chrome, приложение не ответило) - пусто.
 */
export const scrollNote = (
  scrollAt: ((point: Point) => AxScroll | null) | undefined,
  point: Point | null,
  look: Look,
): string => {
  if (!scrollAt || !point) return ''

  const pixel = toShot(look.shot.frame, point)
  let scroll: AxScroll | null

  try {
    scroll = pixel ? scrollAt(point) : null
  } catch {
    return ''
  }

  return scroll && pixel
    ? `The scrolling list or pane under (${pixel.x}, ${pixel.y}) is ${scrollPlace(scroll)}.`
    : ''
}

/**
 * Вызов простоял на паузе человека - модель узнаёт, сколько: пока она ждала, человек мог
 * поменять экран сам. Короче секунды - не пауза, а очередь.
 */
export const pausedNote = (pausedMs: number): string =>
  pausedMs >= 1000
    ? `The user had you paused for ${Math.round(pausedMs / 1000)} s before this call ran; the screen may have changed.`
    : ''

/** Колесо ничего не сдвинуло: конец списка в ту сторону, или в этой точке ничего не листается. */
export const SCROLL_STILL =
  'Nothing on the screen moved: that list or page is already at its end in this direction, or nothing scrolls at this point.'

/** Подпись снимка: какой дисплей, в чём координаты, где мышь (pointer - в пикселях снимка). */
export const shotCaption = (look: Look, pointer: Point | null): string => {
  const displays = orderedDisplays()
  const number = displays.findIndex((one) => one.id === look.display.id) + 1
  const { width, height } = look.shot.frame

  return [
    `${SHOT_CAPTION} ${number} of ${displays.length}, ${width}x${height} px: ` +
      'coordinates of your actions are pixels of this picture.',
    pointer
      ? `The mouse pointer (not drawn) is at (${pointer.x}, ${pointer.y}).`
      : 'The mouse pointer is on another display.',
  ].join(' ')
}

/**
 * Где мышь - для подписи к снимку и выбора дисплея. Не узнать (экран блокировки Windows) - не
 * беда: снимок важнее подписи.
 */
export const pointerOf = (hand: { cursor: () => Point }): Point | null => {
  try {
    return hand.cursor()
  } catch {
    return null
  }
}

/**
 * Снимки Computer Use (ADR 0057, 0216): сразу или когда экран успокоился, и кадр-образец до
 * действия. Что модель видела, помнит агент - камера только снимает.
 */
export class ComputerCamera {
  constructor(private readonly port: CameraPort) {}

  /** Нынешний вид дисплея: он мог поменять размер или пропасть. */
  current(display: Display): Display {
    const displays = orderedDisplays()

    return displays.find((one) => one.id === display.id) ?? displays[0] ?? display
  }

  /** Снимок сразу, без ожидания. */
  async now(display: Display): Promise<Look> {
    const now = this.current(display)
    const mark = this.port.mark()
    const { shot, pixels } = await this.port.hiddenFromShot(() => shootDisplay(now))

    return { shot, pixels, display: now, mark, hasChanged: true, end: null, ms: 0 }
  }

  /** Снимок, когда экран успокоился: кадры подряд, пока картинка меняется (screen-settle.ts). */
  async settled(
    display: Display,
    how: { plan: SettlePlan; signal: AbortSignal; before?: Frame | undefined },
  ): Promise<Look> {
    const now = this.current(display)
    const started = performance.now()
    const settled = await this.port.hiddenFromShot(() =>
      shootSettled(now, how.plan, () => this.port.mark(), how.signal, how.before),
    )

    return {
      shot: settled.shot,
      pixels: settled.pixels,
      display: now,
      mark: settled.look,
      hasChanged: settled.hasChanged,
      end: settled.end,
      ms: performance.now() - started,
    }
  }

  /** Кадр-образец до действия: перемена, которую действие сделало мгновенно, видна сразу. */
  before(display: Display): Promise<Frame> {
    return this.port.hiddenFromShot(() => grabFrame(this.current(display)))
  }
}
