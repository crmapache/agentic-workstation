import type { Asset, MapFrame, ArtifactDoc } from '../schema/document.ts'
import type { Lang } from '../schema/plain.ts'
import { contentWords } from '../words/content.ts'
import type { ContentWords } from '../words/content.ts'
import { inline } from './html.ts'

/** Всё, что блоку нужно знать о странице: язык, слова, числа, адреса файлов. */
export interface Draw {
  lang: Lang
  w: ContentWords
  /** Число по правилам языка страницы, до одной цифры после запятой. */
  num: (value: number) => string
  /** Крупное число коротко: «1.2M», «1,2 млн» - для подписей оси. */
  short: (value: number) => string
  /** Число с приставкой и единицей. */
  shown(value: number, as: { prefix?: string | undefined; unit?: string | undefined }): string
  /** Строка с простой разметкой. */
  text(value: string): string
  /** Дни словами: «Dec 21», «January 4». */
  day(day: string, month?: 'short' | 'long'): string
  month(day: string): string
  weekdays(): string[]
  asset(src: string): { url: string; info: Asset | null }
  frame(points: readonly { lat: number; lon: number }[]): MapFrame | null
  /** Уникальный id внутри страницы: вкладкам и их содержимому. */
  id(name: string): string
}

/** Ключ контура карты: одни и те же точки - один контур, даже если карт несколько. */
export const mapKey = (points: readonly { lat: number; lon: number }[]) => {
  const lats = points.map((point) => point.lat)
  const lons = points.map((point) => point.lon)

  return [Math.min(...lats), Math.max(...lats), Math.min(...lons), Math.max(...lons)]
    .map((value) => value.toFixed(2))
    .join(',')
}

const noon = (day: string) => new Date(`${day}T12:00:00Z`)

export const createDraw = (doc: ArtifactDoc, urlOf: (src: string) => string): Draw => {
  const lang = doc.lang ?? 'en'
  const w = contentWords(lang)
  // Арабские и хинди-страницы с латинскими цифрами: числа на графиках ставит моноширинная сетка.
  const locale = `${lang}-u-nu-latn`
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 })
  const compact = new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 2 })
  const date = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' })
  const formats = {
    short: date({ month: 'short', day: 'numeric' }),
    long: date({ month: 'long', day: 'numeric' }),
    month: date({ month: 'short' }),
    weekday: date({ weekday: 'short' }),
  }
  const num = (value: number) => number.format(value)
  let count = 0

  return {
    lang,
    w,
    num,
    short: (value) => compact.format(value),
    shown: (value, { prefix = '', unit = '' }) =>
      `${value < 0 ? '-' : ''}${prefix}${num(Math.abs(value))}${unit}`,
    text: (value) => inline(value, w.note),
    day: (day, month = 'short') => formats[month].format(noon(day)),
    month: (day) => formats.month.format(noon(day)),
    weekdays: () =>
      Array.from({ length: 7 }, (_, i) =>
        formats.weekday.format(new Date(Date.UTC(2026, 1, 1 + i))),
      ),
    asset: (src) => ({ url: urlOf(src), info: doc.assets?.[src] ?? null }),
    frame: (points) => doc.maps?.[mapKey(points)] ?? null,
    id: (name) => `${name}-${++count}`,
  }
}
