import { fitScale, viewScale } from './view-scale'

/**
 * Размер картинки вкладки для модели (ADR 0040, 0301). Картинка уходит в разговор как есть и стоит
 * токенов в каждом следующем запросе, а у API есть пределы: сторона до 8000 пикселей, до 2000 -
 * когда картинок в разговоре много, до 5 МБ на картинку. Перерос предел - разговор ломается
 * насовсем: каждая следующая реплика несёт ту же картинку. Видимая часть - не больше 1280 по
 * длинной стороне (view-scale.ts), вся страница - до 2000 и не крупнее видимой, область - вблизи, до
 * 1280. Чистые функции - держит тест.
 */

/**
 * Длинная сторона картинки всей страницы: предел API, когда картинок в разговоре много. Меньше
 * нельзя: высокая страница, ужатая до 1280, не читается.
 */
export const PAGE_MAX_SIDE = 2000

/**
 * Вся страница - не выше стольких её ширин: длинную ленту, сжатую до 2000 пикселей, было бы
 * не прочесть. Остальное модель досмотрит прокруткой.
 */
export const FULL_PAGE_MAX_ASPECT = 2

/** base64 картинки длиннее - PNG пересъёмка в JPEG: предел API - 5 МБ на картинку. */
export const SHOT_MAX_BASE64 = 4.5 * 1024 * 1024

/** Качество JPEG по очереди, пока картинка не уложится в предел. */
export const JPEG_QUALITIES = [80, 60, 40] as const

export type Rect = { x: number; y: number; width: number; height: number }

export type ShotMetrics = {
  /** Видимая часть страницы в CSS-пикселях документа (cssVisualViewport). */
  viewport: Rect
  /** Вся страница в CSS-пикселях (cssContentSize). */
  content: { width: number; height: number }
  devicePixelRatio: number
  /**
   * Масштаб страницы в Chrome (cssVisualViewport.zoom): CSS-пикселей в пикселе DIP. Область
   * снимка Chrome ждёт в DIP, и при масштабе не 100% без пересчёта в картинку попадали серые
   * полосы за краем страницы, а её правая и нижняя часть пропадали.
   */
  zoom?: number
}

export type ShotPlan = {
  clip: Rect & { scale: number }
  captureBeyondViewport: boolean
  /** Страница выше показанного: сколько CSS-пикселей сверху на картинке и сколько всего. */
  cut: { shown: number; total: number } | null
  /** Размер картинки в настоящих пикселях. */
  output: { width: number; height: number }
}

const atLeastOne = (value: number) => Math.max(1, Math.ceil(value))

/** Область окна в его CSS-пикселях - в план снимка. scale - пикселей картинки в CSS-пикселе. */
const planClip = (
  { devicePixelRatio, zoom: rawZoom }: ShotMetrics,
  area: Rect,
  scale: number,
): Pick<ShotPlan, 'clip' | 'output'> => {
  const zoom = rawZoom && rawZoom > 0 ? rawZoom : 1

  return {
    clip: {
      x: area.x * zoom,
      y: area.y * zoom,
      width: area.width * zoom,
      height: area.height * zoom,
      // dpr уже включает масштаб страницы: CSS-размер на dpr - настоящие пиксели картинки.
      scale: scale / ratioOf(devicePixelRatio),
    },
    output: { width: Math.round(area.width * scale), height: Math.round(area.height * scale) },
  }
}

const ratioOf = (devicePixelRatio: number) => (devicePixelRatio > 0 ? devicePixelRatio : 1)

/** Видимая часть окна - в масштабе, в котором модель называет точки (view-scale.ts). */
export const planView = (metrics: ShotMetrics): ShotPlan & { scale: number } => {
  const { x, y } = metrics.viewport
  const width = atLeastOne(metrics.viewport.width)
  const height = atLeastOne(metrics.viewport.height)
  const scale = viewScale({ width, height })

  return {
    ...planClip(metrics, { x, y, width, height }, scale),
    captureBeyondViewport: false,
    cut: null,
    scale,
  }
}

/**
 * Вся страница сверху: длинная сторона - не больше PAGE_MAX_SIDE, а текст - не крупнее, чем на
 * картинке видимой части. Невысокая страница в полные 2000 точек стоила вдвое дороже и ничего не
 * добавляла; высокую предел в 2000 ужимает сам.
 */
export const planPage = (metrics: ShotMetrics): ShotPlan => {
  const width = atLeastOne(metrics.content.width)
  const total = atLeastOne(metrics.content.height)
  const height = Math.min(total, atLeastOne(width * FULL_PAGE_MAX_ASPECT))
  const scale = Math.min(
    ratioOf(metrics.devicePixelRatio),
    viewScale(metrics.viewport),
    PAGE_MAX_SIDE / Math.max(width, height),
  )

  return {
    ...planClip(metrics, { x: 0, y: 0, width, height }, scale),
    captureBeyondViewport: true,
    cut: height < total ? { shown: height, total } : null,
  }
}

/**
 * Область окна вблизи (area - в CSS-пикселях окна): в полном размере экрана, пока влезает в
 * предел видимой части. Мелкий текст в широком окне читается так, а не картинкой крупнее для всех.
 */
export const planArea = (metrics: ShotMetrics, area: Rect): ShotPlan => ({
  ...planClip(
    metrics,
    { ...area, x: metrics.viewport.x + area.x, y: metrics.viewport.y + area.y },
    fitScale(area, ratioOf(metrics.devicePixelRatio)),
  ),
  captureBeyondViewport: false,
  cut: null,
})
