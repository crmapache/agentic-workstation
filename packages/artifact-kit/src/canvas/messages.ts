/**
 * Договор холста с окном (ADR 0315). Внутри холста чужой скрипт, поэтому каждое слово отсюда - данные:
 * окно верит только своему фрейму, проверяет поля и само решает, просил ли о них человек.
 */

/** Элемент, на который показал человек: где он и что в нём, словами для агента. */
export type PickedElement = {
  /** Короткое имя для чипа: «Button “Save”». */
  name: string
  selector: string
  text: string
  /** Ближайшие заголовки и подписи вариантов над ним, от общего к частному. */
  inside: string[]
  /** Коробка в пикселях холста от его видимого угла. */
  box: { x: number; y: number; width: number; height: number }
}

export type FromCanvas =
  /** Страница нарисована; page - какая из страниц холста, путём от его корня. */
  | { aw: 'ready'; page: string }
  | { aw: 'picked'; element: PickedElement }
  | { aw: 'pick-off' }
  | { aw: 'link'; href: string }
  /** Где человек остановился: новая версия открывается там же. */
  | { aw: 'place'; page: string; x: number; y: number; hash: string }

export type ToCanvas =
  { aw: 'pick'; on: boolean } | { aw: 'place'; x: number; y: number; hash: string }

/** Адрес моста внутри холста: папка с точкой - своих файлов агент туда не положит (isCanvasPath). */
export const BRIDGE_PATH = '.aw/bridge.js'

/** Вкладка браузера с холстом: её заголовок и адрес самого холста. */
export type CanvasTabData = { title: string; src: string }
