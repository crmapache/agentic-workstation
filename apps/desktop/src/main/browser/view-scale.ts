/**
 * Масштаб картинки видимой части (ADR 0301). В её пикселях модель называет точки для click, hover и
 * scroll, поэтому масштаб - функция окна, а не случайность снимка: его одинаково считают картинка,
 * строка Scroll и перевод точки в CSS-пиксели страницы. Чистые функции - держит тест.
 */

/**
 * Длинная сторона картинки видимой части. Наименьшая, на которой мелкий текст ещё читается: замер
 * 27 декабря 2026 - таблица цен и времени кеглем 10-13 px в окне 1920 точек, три модели. На 1280 -
 * без ошибок у всех, на 1080 и 960 ошибается младшая, на 800 - все. Мельче (окно ещё шире,
 * сноски) - снимок области в полном размере (planArea).
 */
export const VIEW_MAX_SIDE = 1280

/**
 * API считает картинку клетками по 28 пикселей и крупнее стольких клеток ужимает её сам (обычная
 * ступень моделей). Тогда точки модели разошлись бы с нашими.
 */
const PATCH = 28
export const PATCHES_MAX = 1568

/** Окно страницы в CSS-пикселях. */
export type ViewSize = { width: number; height: number }

/** Сколько клеток, они же токены картинки, займёт картинка этого размера. */
export const patchesOf = (width: number, height: number): number =>
  Math.ceil(width / PATCH) * Math.ceil(height / PATCH)

/** Масштаб, при котором картинка влезает в сторону и в клетки; крупнее most не бывает. */
export const fitScale = ({ width, height }: ViewSize, most: number): number => {
  let scale = Math.min(most, VIEW_MAX_SIDE / Math.max(width, height, 1))

  while (patchesOf(Math.round(width * scale), Math.round(height * scale)) > PATCHES_MAX) {
    scale *= 0.995
  }

  return scale
}

/**
 * Пикселей картинки в CSS-пикселе окна. Не больше одного: в окне до 1280 точек пиксель картинки -
 * это пиксель страницы, и числа из скрипта совпадают с точками на ней.
 */
export const viewScale = (view: ViewSize): number => fitScale(view, 1)

/** Масштаб - ровно один: точки картинки и страницы - одни и те же. */
export const isSameScale = (scale: number): boolean => scale > 0.999
