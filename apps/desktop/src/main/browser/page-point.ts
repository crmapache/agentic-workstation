import { BrowserError } from './browser-error'
import type { ScriptNumbers } from './browser-sessions'
import { matchesExpect } from './expect-label'
import type { Page } from './page'
import { hitAt } from './page-hit'
import type { Point, PagePoint } from './page-nodes'
import { viewScale, isSameScale } from './view-scale'
import type { ViewSize } from './view-scale'

/**
 * Точки модели (ADR 0301). Система координат одна: пиксели картинки видимой части. Ими говорят
 * click, hover и scroll, ими же названы области в строке Scroll, а в CSS-пиксели окна их
 * переводит IDE - модель в уме ничего не пересчитывает.
 *
 * Чужие числа сюда не пускаются. Картинка всей страницы - в другом масштабе и с другого места.
 * Скрипт (evaluate) меряет страницу в CSS-пикселях: до ADR 0301 почти половина кликов по точке
 * брала числа из getBoundingClientRect, и в широком окне они указали бы мимо - на соседнюю строку с
 * такой же кнопкой, где и expect не спас бы. Поэтому такой клик - отказ с дорогой дальше: вернуть из
 * скрипта сам элемент и нажать по его ссылке. Окно до 1280 точек - пиксели одни и те же, и всё можно.
 */

/** Картинка, которую модель видела последней: видимая часть - с её масштабом, или вся страница. */
export type PagePicture =
  | { kind: 'view'; view: ViewSize; scale: number }
  /** Точек с неё не называют: другой масштаб и другое место. */
  | { kind: 'page' }

type Metrics = {
  cssVisualViewport?: { clientWidth: number; clientHeight: number }
}

/** Ширина окна гуляет на полосу прокрутки: это ещё то же окно. */
const SAME_WIDTH_PX = 20

/** Чем скрипт меряет места на странице. */
const MEASURES =
  /getBoundingClientRect|getClientRects|getBoxQuads|getBBox|getScreenCTM|elements?FromPoint|\b(?:client|page|screen|offset)(?:X|Y|Left|Top)\b/

const NUMBERS = /-?\d+(?:\.\d+)?/g

/** Столько последних чисел скрипта помнить: длинный список прямоугольников - тоже места. */
const NUMBERS_MAX = 4000

/** x и y одного места стоят в ответе скрипта рядом: дальше - это уже чужие числа. */
const PAIR_GAP = 8

const REF_ADVICE =
  'To click something a script finds, return the element itself from evaluate: the answer gives its ref, click that.'

/** Размер видимой части в CSS-пикселях - тот же, что у картинки. */
const viewOf = async (page: Page): Promise<ViewSize> => {
  const { cssVisualViewport: view } = await page.cdp<Metrics>('Page.getLayoutMetrics')

  return { width: view?.clientWidth ?? 800, height: view?.clientHeight ?? 600 }
}

/** Масштаб, в котором модель сейчас называет точки: её последней картинки или нынешнего окна. */
export const pointScale = (page: Page, view: ViewSize): number => {
  const { picture } = page.tab

  return picture?.kind === 'view' && Math.abs(picture.view.width - view.width) <= SAME_WIDTH_PX
    ? picture.scale
    : viewScale(view)
}

/**
 * Скрипт модели ответил. Мерил ли он места: тогда его числа - CSS-пиксели страницы, и за точку
 * картинки их принимать нельзя.
 */
export const noteScript = (page: Page, expression: string, answer: string): boolean => {
  if (!MEASURES.test(expression)) return false

  const { tab } = page
  const values = [
    ...(tab.scriptNumbers?.values ?? []),
    ...(answer.match(NUMBERS) ?? []).map(Number),
  ]

  tab.scriptNumbers = { values: values.slice(-NUMBERS_MAX), isFresh: true }

  return true
}

/** Модель получила картинку: точки теперь с неё. */
export const notePicture = (page: Page, picture: PagePicture): void => {
  page.tab.picture = picture

  if (picture.kind === 'view' && page.tab.scriptNumbers) page.tab.scriptNumbers.isFresh = false
}

/**
 * Точка после замера скриптом - всё-таки с картинки, и это не догадка: подпись expect стоит там, где
 * она на картинке, и не стоит там, куда попали бы эти же числа пикселями страницы. Одинаковые
 * подписи в обоих местах («Select» в каждой строке) ничего не доказывают.
 */
const isProvedByLabel = async (
  page: Page,
  at: Point,
  point: Point,
  expect: string | undefined,
): Promise<boolean> => {
  if (expect === undefined) return false

  const labelled = async (where: Point) => {
    const hit = await hitAt(page, where)

    return hit !== null && matchesExpect(hit.name, expect)
  }

  return (await labelled(point)) && !(await labelled(at))
}

/** Стоят ли обе координаты рядом в ответах скрипта: тогда точка - оттуда, а не с картинки. */
const isFromScript = ({ values }: ScriptNumbers, { x, y }: Point): boolean =>
  values.some(
    (value, index) =>
      Math.abs(value - x) <= 1 &&
      values
        .slice(Math.max(0, index - PAIR_GAP), index + PAIR_GAP + 1)
        .some((other) => Math.abs(other - y) <= 1),
  )

const refused = (at: Point, reason: string, next: string) =>
  new BrowserError(
    'bad-request',
    `(${at.x}, ${at.y}) ${reason} Nothing was clicked or moved. ${next}`,
  )

/** Предупреждение к ответу скрипта, который мерил места: пока масштаб картинки не один к одному. */
export const scriptNote = async (page: Page): Promise<string | null> => {
  if (isSameScale(pointScale(page, await viewOf(page)))) return null

  return `These are page (CSS) pixels, not x,y for click, hover and scroll: the screenshot of this wide window is smaller. ${REF_ADVICE}`
}

/**
 * Что с точкой сделают: нажмут или наведут мышь (press; expect - подпись того, что под ней) или
 * покрутят колесо.
 */
export type PointUse = { kind: 'press'; expect?: string | undefined } | { kind: 'wheel' }

/**
 * Точка модели - в CSS-пикселях окна. Нажатию число из скрипта, со снимка всей страницы или прежнего
 * окна - отказ, а не клик мимо. Колесу хватает перевода: точку ему называет и строка Scroll, а
 * крутит оно всю область.
 */
export const pagePoint = async (page: Page, at: Point, use: PointUse): Promise<PagePoint> => {
  const view = await viewOf(page)
  const { picture, scriptNumbers } = page.tab
  const scale = pointScale(page, view)
  // Целые, как проверка попадания; край картинки - ещё окно: за ним под мышью не было бы ничего.
  const point = {
    x: Math.min(Math.round(at.x / scale), Math.floor(view.width) - 1),
    y: Math.min(Math.round(at.y / scale), Math.floor(view.height) - 1),
  }

  if (use.kind === 'press') {
    if (picture?.kind === 'page') {
      throw refused(
        at,
        'can not be placed: your last screenshot is the full page, and x,y are pixels of a screenshot of the visible part.',
        'Click by ref, or scroll there, take a screenshot without fullPage and read the point from it.',
      )
    }

    if (picture?.kind === 'view' && Math.abs(picture.view.width - view.width) > SAME_WIDTH_PX) {
      throw refused(
        at,
        'is from a screenshot of another window size: the window or the page zoom changed since.',
        'Take a new screenshot and read the point from it.',
      )
    }

    if (
      scriptNumbers &&
      !isSameScale(scale) &&
      (scriptNumbers.isFresh || isFromScript(scriptNumbers, at)) &&
      !(await isProvedByLabel(page, at, point, use.expect))
    ) {
      throw refused(
        at,
        'may be page (CSS) pixels from your script: x,y are pixels of the screenshot, and in this wide window they differ.',
        `${REF_ADVICE} Or take a screenshot and read the point from it.`,
      )
    }
  }

  const [width, height] = [Math.round(view.width * scale), Math.round(view.height * scale)]

  if (at.x < 0 || at.y < 0 || at.x > width || at.y > height) {
    throw refused(
      at,
      `is outside the visible part: its screenshot is ${width}x${height}.`,
      `Scroll there first. ${REF_ADVICE}`,
    )
  }

  return { ...point, shown: at }
}

/** Пиксели прокрутки модели (deltaX, deltaY) - в CSS-пиксели: та же система, что у точек. */
export const pageDelta = async (page: Page, dx: number, dy: number): Promise<Point> => {
  if (!dx && !dy) return { x: 0, y: 0 }

  const scale = pointScale(page, await viewOf(page))

  return { x: Math.round(dx / scale), y: Math.round(dy / scale) }
}
