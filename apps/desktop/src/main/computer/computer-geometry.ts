import { ComputerError } from './computer-error'
import { HAND_DRIFT_PT, SHOT_MAX_SIDE, SHOT_MAX_PIXELS } from './computer.constants'
import type { Point } from './computer.types'

/** Прямоугольник в точках экрана macOS. */
export type Rect = { x: number; y: number; width: number; height: number }

/** Дисплей: id - как у screen Electron и у источника desktopCapturer. */
export type Display = {
  id: number
  bounds: Rect
  scaleFactor: number
  isMain: boolean
  /** Рабочая часть: без строки меню и Dock (ожидание по экрану смотрит только её, ADR 0216). */
  workArea?: Rect | undefined
}

/**
 * Последний снимок, который видела модель: с какого дисплея и какого размера в пикселях.
 * Координаты её действий - пиксели этого снимка; рука переводит их в точки экрана.
 */
export type ShotFrame = { display: Display; width: number; height: number }

/**
 * Точки курсора разошлись больше, чем система сдвигает его сама (округление до пикселя, прижим к
 * краю дисплея): значит, мышь двигал не тот, кто ставил.
 */
export const isApart = (a: Point, b: Point): boolean =>
  Math.hypot(a.x - b.x, a.y - b.y) > HAND_DRIFT_PT

/** Дальше int32 Electron окно не ставит. */
const WINDOW_COORDINATE_MAX = 2 ** 31 - 1

/**
 * Координата окна для setPosition: Electron принимает там только целое int32, а Math.round из
 * [-0.5, 0) даёт -0, которое V8 целым не считает, - «Error processing argument at index 1,
 * conversion failure from». Так стрелка ИИ не вставала, когда курсор человека стоял на 39.5 точки
 * от верха экрана (Retina даёт полуточки), и вместе с ней падал каждый клик. «+ 0» делает из -0
 * обычный ноль.
 */
export const windowCoordinate = (value: number): number =>
  Math.min(WINDOW_COORDINATE_MAX, Math.max(-WINDOW_COORDINATE_MAX, Math.round(value))) + 0

/**
 * Координата точки, на которую рука ведёт мышь, - не число (сбой пересчёта снимка в точки экрана):
 * имя оси, а не отказ CoreGraphics или Electron без смысла. Нет такой - null.
 */
export const brokenAxisOf = (point: Point): 'x' | 'y' | null => {
  if (!Number.isFinite(point.x)) return 'x'

  return Number.isFinite(point.y) ? null : 'y'
}

/** Размер снимка дисплея для модели: по пропорциям дисплея, в пределах SHOT_MAX_*. */
export const shotSize = (bounds: Rect): { width: number; height: number } => {
  const scale = Math.min(
    1,
    SHOT_MAX_SIDE / Math.max(bounds.width, bounds.height),
    Math.sqrt(SHOT_MAX_PIXELS / (bounds.width * bounds.height)),
  )

  return {
    width: Math.max(1, Math.floor(bounds.width * scale)),
    height: Math.max(1, Math.floor(bounds.height * scale)),
  }
}

/**
 * Пиксель снимка - точка экрана. Мимо снимка не бывает: модель ошиблась на край - точка
 * прижимается к краю дисплея, а не уходит на соседний.
 */
export const toScreen = (frame: ShotFrame, x: number, y: number): Point => {
  const { bounds } = frame.display
  const clamp = (value: number, size: number) => Math.min(Math.max(value, 0), size - 1)

  return {
    x: bounds.x + clamp((x * bounds.width) / frame.width, bounds.width),
    y: bounds.y + clamp((y * bounds.height) / frame.height, bounds.height),
  }
}

/** Точка экрана - пиксель снимка; точка на другом дисплее - null. */
export const toShot = (frame: ShotFrame, point: Point): Point | null => {
  const { bounds } = frame.display
  const x = point.x - bounds.x
  const y = point.y - bounds.y

  if (x < 0 || y < 0 || x >= bounds.width || y >= bounds.height) return null

  return {
    x: Math.round((x * frame.width) / bounds.width),
    y: Math.round((y * frame.height) / bounds.height),
  }
}

/** Дисплей, на котором точка; мимо всех - главный. */
export const displayAt = (displays: readonly Display[], point: Point): Display | undefined =>
  displays.find(
    ({ bounds }) =>
      point.x >= bounds.x &&
      point.y >= bounds.y &&
      point.x < bounds.x + bounds.width &&
      point.y < bounds.y + bounds.height,
  ) ?? displays.find((display) => display.isMain)

/**
 * Какой дисплей снимать: названный номером (с 1, в порядке модели), иначе дисплей прошлого снимка
 * (lastId), иначе тот, где мышь, иначе первый. Номера нет или дисплеев нет - ошибка словами модели.
 */
export const displayToShoot = (
  displays: readonly Display[],
  number: number | null,
  lastId: number | undefined,
  pointer: Point | null,
): Display => {
  if (number !== null) {
    const chosen = displays[number - 1]

    if (!chosen) {
      throw new ComputerError(
        'failed',
        `There is no display ${number}: there are ${displays.length}.`,
      )
    }

    return chosen
  }

  const chosen =
    displays.find((display) => display.id === lastId) ??
    displayAt(displays, pointer ?? { x: Number.NaN, y: Number.NaN }) ??
    displays[0]

  if (!chosen) throw new ComputerError('failed', 'macOS reports no displays.')

  return chosen
}

/**
 * Область снимка (x0, y0 - x1, y1 в его пикселях) - прямоугольник в точках экрана для
 * подробного снимка. Перевёрнутые углы выправляются, область за краем обрезается.
 */
export const regionOf = (frame: ShotFrame, corners: [number, number, number, number]): Rect => {
  const [x0, y0, x1, y1] = corners
  const from = toScreen(frame, Math.min(x0, x1), Math.min(y0, y1))
  const to = toScreen(frame, Math.max(x0, x1), Math.max(y0, y1))

  return {
    x: from.x,
    y: from.y,
    width: Math.max(1, to.x - from.x),
    height: Math.max(1, to.y - from.y),
  }
}

/**
 * Тот же ли это дисплей, что на снимке: id, место, размер и плотность. Человек отключил монитор,
 * поменял разрешение или расположение экранов - точки старого снимка уже не те.
 */
export const isSameDisplay = (shot: Display, now: Display | undefined): boolean =>
  now !== undefined &&
  now.id === shot.id &&
  now.scaleFactor === shot.scaleFactor &&
  now.bounds.x === shot.bounds.x &&
  now.bounds.y === shot.bounds.y &&
  now.bounds.width === shot.bounds.width &&
  now.bounds.height === shot.bounds.height
