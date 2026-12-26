import { LINK } from '../schema/plain.ts'
import type { Tone } from '../schema/plain.ts'
import { ICON_DATA } from './icon-data.ts'
import type { IconName } from './icon-names.ts'

/**
 * Разметка строками. Содержание страницы пишет модель, а публичную страницу открывает кто угодно,
 * поэтому в разметку ничего не попадает мимо esc(), числа - мимо px()/pc(): чужой текст остаётся
 * текстом, даже если схему обошли.
 */
const CODES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}
export const esc = (value: unknown) =>
  String(value).replace(/[&<>"']/g, (char) => CODES[char] ?? char)

/** Число в стиле: два знака после запятой, не число - ноль. */
export const px = (value: number) => {
  const number = Number(value)

  return Number.isFinite(number) ? String(Math.round(number * 100) / 100) : '0'
}
export const pc = (value: number) => `${px(value)}%`

export const each = <Item>(items: readonly Item[], draw: (item: Item, index: number) => string) =>
  items.map(draw).join('')

/** Рисунок значка 24 на 24 в размере, которым он стоит на странице. */
export const glyph = (drawing: string, size: number) =>
  `<svg class="ic" style="--s:${size}px" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${drawing}</svg>`

export const icon = (name: IconName, size = 18) => glyph(ICON_DATA[name] ?? '', size)

/** Есть заглавная или цифра - строка встаёт в коробку по заглавным, иначе по строчным. */
export const isLower = (text: string) => !/[\p{Lu}\p{Nd}]/u.test(text)

/** Подпись рядом со значком и в коробке: серединой букв, а не рамкой строки. */
export const cap = (text: string) =>
  `<span class="cap"${isLower(text) ? ' data-case="lower"' : ''}>${esc(text)}</span>`

/** Метка. Длинной можно встать в две строки, короткая рвётся только вместе со своей колонкой. */
export const badge = (text: string, tone: Tone = 'plain') =>
  `<span class="badge${text.length > 18 ? ' is-long' : ''}" data-tone="${esc(tone)}">${cap(text)}</span>`

/** Значок в мягком квадрате: начало выноски, узла схемы, варианта. */
export const chip = (name: IconName, tone?: Tone) =>
  `<span class="chip"${tone ? ` data-tone="${esc(tone)}"` : ''}>${icon(name, 20)}</span>`

/** Самое длинное слово подписи: по нему меряется место, чтобы слово не рвалось. */
export const longest = (texts: readonly string[]) =>
  Math.max(0, ...texts.flatMap((text) => text.split(/\s+/).map((word) => word.length)))

/** Подсказка графика: заголовок и строки «цвет, название, значение». */
export type TipRow = readonly [color: string, name: string, value: string]
export const tip = (head: string, rows: readonly TipRow[]) =>
  `data-tip="${esc(JSON.stringify([head, rows]))}"`

/**
 * Простая разметка в строке: **жирный**, *курсив*, `код`, ==выделение==, [ссылка](адрес), [^1].
 * Экранируется всё сразу, теги ставятся поверх уже безопасного текста.
 */
export const inline = (text: string, noteName = 'Note'): string => {
  const codes: string[] = []
  const safe = esc(text).replace(/`([^`\n]+)`/g, (_, code: string) => {
    codes.push(`<code${code.length < 24 ? ' class="is-short"' : ''}>${code}</code>`)

    return `\u0000${codes.length - 1}\u0000`
  })

  return (
    safe
      .replace(
        /\[\^(\d{1,2})\]/g,
        (_, n: string) =>
          `&NoBreak;<sup class="ref"><a href="#note-${n}" id="ref-${n}" aria-label="${esc(noteName)} ${n}">${n}</a></sup>`,
      )
      .replace(/\[([^\]\n]+)\]\(([^)\s]+)\)/g, (whole, name: string, href: string) => {
        const address = href.replaceAll('&amp;', '&')
        if (!LINK.test(address)) return whole

        return address.startsWith('#')
          ? `<a href="${href}">${name}</a>`
          : `<a href="${href}" target="_blank" rel="noreferrer nofollow">${name}</a>`
      })
      .replace(/\*\*([^*\n]+(?:\*[^*\n]+)*)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[\s(])\*([^*\s][^*\n]*)\*(?=$|[\s).,;:!?])/g, '$1<span class="soft">$2</span>')
      .replace(/==([^=\n]+)==/g, '<mark>$1</mark>')
      // eslint-disable-next-line no-control-regex -- метка куска кода, которого разметка не касается
      .replace(/\u0000(\d+)\u0000/g, (_, i: string) => codes[Number(i)] ?? '')
  )
}
