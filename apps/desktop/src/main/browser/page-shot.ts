import { BrowserError } from './browser-error'
import type { Page } from './page'
import type { Point } from './page-nodes'
import { pointScale, notePicture } from './page-point'
import { planArea, planPage, planView, JPEG_QUALITIES, SHOT_MAX_BASE64 } from './screenshot-plan'
import type { Rect, ShotPlan, ShotMetrics } from './screenshot-plan'
import { isSameScale } from './view-scale'
import { whileShooting } from './while-shooting'

/**
 * Картинка вкладки для модели (ADR 0040, 0301): видимая часть, вся страница сверху или область
 * вблизи. Видимая часть - в масштабе, пикселями которой модель называет точки (page-point.ts).
 */

/**
 * Картинка вкладки, которую Chrome не рисует (фон, свёрнутое окно), может не прийти вовсе -
 * дольше этого не ждать, а ответить деревом.
 */
const SCREENSHOT_TIMEOUT_MS = 15_000

/** Что снять. area - углы области в пикселях картинки видимой части. */
export type ShotWish =
  { kind: 'view' } | { kind: 'page' } | { kind: 'area'; from: Point; to: Point }

/** Картинка вкладки: base64, формат и что модели о ней знать; нечего - null. */
export type Shot = { data: string; mimeType: 'image/png' | 'image/jpeg'; note: string | null }

type LayoutMetrics = {
  cssVisualViewport?: {
    pageX: number
    pageY: number
    clientWidth: number
    clientHeight: number
    zoom?: number
  }
  cssContentSize?: { width: number; height: number }
}

/**
 * Картинку не дал сам рисунок: Chrome не рисует вкладку и не отвечает или отвечает отказом
 * снимка. Остальное (нет отладчика, кадр закрыл вкладку) - не повод отвечать деревом: оно упало
 * бы тем же и спрятало бы настоящую причину.
 */
const isUnpainted = (error: unknown): error is BrowserError =>
  error instanceof BrowserError && (error.code === 'timeout' || error.code === 'cdp')

const metricsOf = async (page: Page): Promise<ShotMetrics> => {
  const [metrics, ratio] = await Promise.all([
    page.cdp<LayoutMetrics>('Page.getLayoutMetrics'),
    page.cdp<{ result?: { value?: unknown } }>('Runtime.evaluate', {
      expression: 'window.devicePixelRatio',
      returnByValue: true,
    }),
  ])
  const view = metrics.cssVisualViewport
  const viewport: Rect = view
    ? { x: view.pageX, y: view.pageY, width: view.clientWidth, height: view.clientHeight }
    : { x: 0, y: 0, width: 800, height: 600 }

  return {
    viewport,
    content: metrics.cssContentSize ?? viewport,
    devicePixelRatio: typeof ratio.result?.value === 'number' ? ratio.result.value : 1,
    zoom: view?.zoom ?? 1,
  }
}

/** Снять по плану. PNG тяжелее 4.5 МБ в base64 переснимается в JPEG. */
const capture = (page: Page, plan: ShotPlan): Promise<Omit<Shot, 'note'>> =>
  whileShooting(page.tab, () => takePicture(page, plan))

const takePicture = async (page: Page, plan: ShotPlan): Promise<Omit<Shot, 'note'>> => {
  const take = async (format: 'png' | 'jpeg', quality?: number) => {
    try {
      const { data } = await page.cdp<{ data: string }>(
        'Page.captureScreenshot',
        {
          format,
          ...(quality ? { quality } : {}),
          fromSurface: true,
          captureBeyondViewport: plan.captureBeyondViewport,
          clip: plan.clip,
        },
        { timeoutMs: SCREENSHOT_TIMEOUT_MS },
      )

      return data
    } catch (error) {
      throw isUnpainted(error) ? new BrowserError('not-painted', error.message) : error
    }
  }

  let data = await take('png')

  if (data.length <= SHOT_MAX_BASE64) return { data, mimeType: 'image/png' }

  for (const quality of JPEG_QUALITIES) {
    data = await take('jpeg', quality)

    if (data.length <= SHOT_MAX_BASE64) break
  }

  return { data, mimeType: 'image/jpeg' }
}

/** Видимая часть. Окно шире картинки - сказать, чьи пиксели называть и как разглядеть мелкое. */
const viewShot = async (page: Page, metrics: ShotMetrics): Promise<Shot> => {
  const plan = planView(metrics)
  const shot = await capture(page, plan)
  const { width, height } = plan.output

  notePicture(page, { kind: 'view', view: metrics.viewport, scale: plan.scale })

  return {
    ...shot,
    note: isSameScale(plan.scale)
      ? null
      : `x,y are pixels of this ${width}x${height} picture. Text in it too small to read - a close-up with area.`,
  }
}

const pageShot = async (page: Page, metrics: ShotMetrics): Promise<Shot> => {
  const plan = planPage(metrics)
  const shot = await capture(page, plan)
  const cut = plan.cut
    ? `The page is ${plan.cut.total} px tall; the picture shows the top ${plan.cut.shown} px. Scroll and take a screenshot of the visible part for the rest.`
    : null

  notePicture(page, { kind: 'page' })

  return {
    ...shot,
    note: [
      cut,
      'This is the full page: click what you see here by ref. x,y come only from a screenshot of the visible part.',
    ]
      .filter(Boolean)
      .join(' '),
  }
}

/** Область - в пикселях картинки видимой части; углы в любом порядке, лишнее за краем - прочь. */
const areaOf = (page: Page, { viewport }: ShotMetrics, from: Point, to: Point): Rect => {
  if (page.tab.picture?.kind === 'page') {
    throw new BrowserError(
      'bad-request',
      'Your last screenshot is the full page, and area is in pixels of a screenshot of the visible part. Scroll there, take a screenshot without fullPage, then the area.',
    )
  }

  const scale = pointScale(page, viewport)
  const inside = (value: number, most: number) => Math.min(Math.max(value / scale, 0), most)
  const left = inside(Math.min(from.x, to.x), viewport.width)
  const top = inside(Math.min(from.y, to.y), viewport.height)
  const width = inside(Math.max(from.x, to.x), viewport.width) - left
  const height = inside(Math.max(from.y, to.y), viewport.height) - top

  if (width < 4 || height < 4) {
    throw new BrowserError(
      'bad-request',
      `The area is empty: its corners are pixels of the screenshot of the visible part, which is ${Math.round(viewport.width * scale)}x${Math.round(viewport.height * scale)}.`,
    )
  }

  return { x: left, y: top, width, height }
}

const areaShot = async (page: Page, metrics: ShotMetrics, area: Rect): Promise<Shot> => ({
  ...(await capture(page, planArea(metrics, area))),
  note: 'A close-up, only to read: x,y are still pixels of the screenshot of the whole visible part, not of this picture.',
})

export const screenshot = async (page: Page, wish: ShotWish): Promise<Shot> => {
  const metrics = await metricsOf(page)

  if (wish.kind === 'page') return pageShot(page, metrics)

  if (wish.kind === 'view') return viewShot(page, metrics)

  return areaShot(page, metrics, areaOf(page, metrics, wish.from, wish.to))
}
