import { screen, desktopCapturer } from 'electron'
import type { NativeImage } from 'electron'

import { IS_WINDOWS } from '../platform'
import { ComputerError } from './computer-error'
import { shotSize } from './computer-geometry'
import type { Rect, Display, ShotFrame } from './computer-geometry'
import { LIVE_MOTION } from './computer-hand'
import { SHOT_JPEG_QUALITY, SHOT_MAX_PNG_BASE64 } from './computer.constants'
import { SettleWatch } from './screen-settle'
import type { Area, Frame, SettleEnd, SettlePlan } from './screen-settle'

/** Картинка для модели: base64 и тип. */
export type Picture = { data: string; mimeType: 'image/png' | 'image/jpeg' }

export type Shot = Picture & { frame: ShotFrame }

const NO_PICTURE = IS_WINDOWS
  ? 'Windows gave an empty picture of the screen (the screen may be locked). Ask the user to ' +
    'unlock it.'
  : 'macOS gave an empty picture of the screen: the IDE has no Screen Recording permission. ' +
    'Ask the user to allow it in Agentic Workstation → Connectors → Computer Use.'

/** Дисплеи в точках macOS, главный - отмечен. */
export const listDisplays = (): Display[] => {
  const main = screen.getPrimaryDisplay().id

  return screen.getAllDisplays().map((display) => ({
    id: display.id,
    bounds: display.bounds,
    scaleFactor: display.scaleFactor,
    isMain: display.id === main,
    workArea: display.workArea,
  }))
}

/** Дисплей, на котором сейчас курсор; пропал - null. */
export const displayAtCursor = (): Display | null => {
  const { id } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())

  return listDisplays().find((display) => display.id === id) ?? null
}

/** Дисплеи по порядку для модели: главный - 1, остальные - слева направо. */
export const orderedDisplays = (): Display[] =>
  listDisplays().sort(
    (a, b) =>
      Number(b.isMain) - Number(a.isMain) || a.bounds.x - b.bounds.x || a.bounds.y - b.bounds.y,
  )

/** Номер дисплея для модели (главный - 1) по его id; такого нет - null. */
export const displayNumberOf = (displayId: number): number | null => {
  const at = orderedDisplays().findIndex((display) => display.id === displayId)

  return at < 0 ? null : at + 1
}

type GrabListener = (display: Display, image: NativeImage) => void

const grabListeners = new Set<GrabListener>()

/** Слышать каждый снимок экрана (живая картинка, ADR 0310); ответ - перестать. */
export const onGrab = (listener: GrabListener): (() => void) => {
  grabListeners.add(listener)

  return () => grabListeners.delete(listener)
}

/**
 * Снимок дисплея нужного размера. desktopCapturer снимает все дисплеи разом - берём свой по
 * id; без разрешения «Запись экрана» macOS отдаёт пустые картинки.
 */
const grab = async (display: Display, size: { width: number; height: number }) => {
  const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: size })
  const source =
    sources.find((one) => one.display_id === String(display.id)) ??
    // Без id источник бывает только у единственного экрана; чужой экран вместо пропавшего -
    // никогда.
    (sources.length === 1 && !sources[0]?.display_id ? sources[0] : undefined)

  if (!source) {
    throw new ComputerError('no-shot', 'That display is gone. Take a new screenshot.')
  }

  if (source.thumbnail.isEmpty()) throw new ComputerError('no-access', NO_PICTURE)

  for (const listener of grabListeners) listener(display, source.thumbnail)

  return source.thumbnail
}

/** PNG, пока он не тяжёлый; рабочий стол с фотографией - JPEG. */
const encode = (image: NativeImage): Picture => {
  const png = image.toPNG().toString('base64')

  if (png.length <= SHOT_MAX_PNG_BASE64) return { data: png, mimeType: 'image/png' }

  return { data: image.toJPEG(SHOT_JPEG_QUALITY).toString('base64'), mimeType: 'image/jpeg' }
}

const shotOf = (display: Display, image: NativeImage): Shot => {
  const { width, height } = image.getSize()

  return { ...encode(image), frame: { display, width, height } }
}

const frameOf = (image: NativeImage): Frame => ({ bitmap: image.toBitmap(), ...image.getSize() })

/** Снимок для модели и его пиксели: с ними сравнит кадры следующее ожидание (ADR 0216). */
export type SeenShot = { shot: Shot; pixels: Frame }

/** Снимок дисплея для модели: размер - shotSize, координаты действий - его пиксели. */
export const shootDisplay = async (display: Display): Promise<SeenShot> => {
  const image = await grab(display, shotSize(display.bounds))

  return { shot: shotOf(display, image), pixels: frameOf(image) }
}

/** Рабочая часть дисплея в пикселях кадра размера снимка: без строки меню и Dock. */
const areaOf = (display: Display, frame: { width: number; height: number }): Area | undefined => {
  const { bounds, workArea } = display

  if (!workArea) return undefined

  const scale = frame.width / bounds.width

  return {
    x: (workArea.x - bounds.x) * scale,
    y: (workArea.y - bounds.y) * scale,
    width: workArea.width * scale,
    height: workArea.height * scale,
  }
}

/**
 * Клетки-анимации, найденные прошлыми ожиданиями, по дисплею и размеру кадра - до какого
 * времени помнить: мигающий значок или крутилка в чужом окне не держат снимок каждого действия.
 */
const ANIMATION_MEMORY_MS = 60_000
const knownAnimations = new Map<string, Map<number, number>>()

/** Кадр дисплея размера снимка - точка отсчёта перед действием (ADR 0216). */
export const grabFrame = async (display: Display): Promise<Frame> =>
  frameOf(await grab(display, shotSize(display.bounds)))

/** Снять дисплей ради живой картинки: сам снимок уходит слушателям (onGrab). */
export const grabForLive = (display: Display): Promise<unknown> =>
  grab(display, shotSize(display.bounds))

/**
 * Промежуток между кадрами ожидания: снимок стоит около 35 мс (замер ADR 0216), чаще - лишняя
 * работа процессора, реже - лишнее ожидание.
 */
const FRAME_GAP_MS = 60

/** Снимок, когда экран успокоился: что было на экране перед ним (look) и чем кончилось ожидание. */
export type SettledShot<T> = SeenShot & { look: T; end: SettleEnd; hasChanged: boolean }

/**
 * Снимок дисплея, когда экран успокоился (ADR 0216, screen-settle.ts): кадры подряд, пока
 * картинка меняется, но не дольше потолка плана. Последний кадр и есть снимок - второй раз не
 * снимаем. look читается перед каждым кадром (окна и время ввода): снимку достаётся то, что было
 * перед ним. before - кадр до действия: перемена, которую действие сделало сразу, тоже перемена.
 */
export const shootSettled = async <T>(
  display: Display,
  plan: SettlePlan,
  look: () => T,
  signal: AbortSignal | undefined,
  before?: Frame,
): Promise<SettledShot<T>> => {
  const size = shotSize(display.bounds)
  const memoryKey = `${display.id}:${size.width}x${size.height}`
  const known = knownAnimations.get(memoryKey) ?? new Map<number, number>()
  const now = Date.now()
  const watch = new SettleWatch(plan, {
    area: areaOf(display, size),
    animated: [...known].filter(([, until]) => until > now).map(([cell]) => cell),
  })
  const started = performance.now()

  if (before) watch.see(before, 0)

  for (;;) {
    const seen = look()
    const image = await grab(display, size)
    const at = performance.now() - started
    const pixels = frameOf(image)
    const end = watch.see(pixels, at)

    if (end) {
      const until = Date.now() + ANIMATION_MEMORY_MS

      for (const cell of watch.found) known.set(cell, until)

      knownAnimations.set(memoryKey, known)

      const shot = shotOf(display, image)

      return { shot, pixels, look: seen, end, hasChanged: watch.hasChanged }
    }

    await LIVE_MOTION.sleep(FRAME_GAP_MS - (performance.now() - started - at), signal)
  }
}

/**
 * Подробный снимок области дисплея: в полной плотности экрана (мелкий текст читается), не
 * крупнее предела снимка.
 */
export const shootRegion = async (display: Display, region: Rect): Promise<Picture> => {
  const { bounds, scaleFactor } = display
  const image = await grab(display, {
    width: Math.round(bounds.width * scaleFactor),
    height: Math.round(bounds.height * scaleFactor),
  })
  const scale = image.getSize().width / bounds.width
  const crop = image.crop({
    x: Math.round((region.x - bounds.x) * scale),
    y: Math.round((region.y - bounds.y) * scale),
    width: Math.max(1, Math.round(region.width * scale)),
    height: Math.max(1, Math.round(region.height * scale)),
  })

  if (crop.isEmpty()) {
    throw new ComputerError('no-shot', 'That region is outside the display. Take a new screenshot.')
  }

  const size = crop.getSize()
  const fit = shotSize({ x: 0, y: 0, ...size })

  return encode(fit.width < size.width ? crop.resize({ ...fit, quality: 'best' }) : crop)
}

/** Пиксели области дисплея: кадр, где на экране его левый верхний угол и пикселей на точку. */
export type RegionPixels = { frame: Frame; origin: { x: number; y: number }; scale: number }

/**
 * Пикселей в кадре области не больше этого: подгонка подсветки Walkthrough разбирает его целиком
 * (ADR 0246). Мелкая область - в полной плотности экрана, крупная - реже.
 */
const REGION_MAX_PIXELS = 3_000_000

/**
 * Пиксели области дисплея (в точках экрана) - для подгонки подсветки к тому, что на экране на
 * самом деле: в полной плотности, чтобы поле выреза было ровным до точки.
 */
export const grabRegion = async (display: Display, region: Rect): Promise<RegionPixels> => {
  const { bounds, scaleFactor } = display
  const density = Math.min(
    scaleFactor,
    Math.sqrt(REGION_MAX_PIXELS / Math.max(1, region.width * region.height)),
  )
  const image = await grab(display, {
    width: Math.round(bounds.width * density),
    height: Math.round(bounds.height * density),
  })
  const scale = image.getSize().width / bounds.width
  const x = Math.max(0, Math.floor((region.x - bounds.x) * scale))
  const y = Math.max(0, Math.floor((region.y - bounds.y) * scale))
  const crop = image.crop({
    x,
    y,
    width: Math.max(1, Math.round(region.width * scale)),
    height: Math.max(1, Math.round(region.height * scale)),
  })

  if (crop.isEmpty()) {
    throw new ComputerError('no-shot', 'That region is outside the display.')
  }

  return {
    frame: frameOf(crop),
    origin: { x: bounds.x + x / scale, y: bounds.y + y / scale },
    scale,
  }
}
