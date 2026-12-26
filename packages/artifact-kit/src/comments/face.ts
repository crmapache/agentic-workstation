import { glyph } from '../draw/html.ts'
import { el, capNode } from '../runtime/dom.ts'
import type { Lang } from '../schema/plain.ts'
import { aiSign } from './ai-signs.ts'
import { sideOf } from './thread.ts'
import type { Message } from './thread.ts'

/** Лица и время: одинаковы в карточках, метках и поле ответа. */
const hue = (who: string) =>
  ([...who].reduce((sum, char) => sum + (char.codePointAt(0) ?? 0), 0) * 47) % 360

export const face = (who: string) => {
  const [first] = new Intl.Segmenter().segment(who.trim())
  const node = el('i', { className: 'cm-face' }, capNode(first?.segment.toUpperCase() ?? '?'))
  node.style.setProperty('--h', String(hue(who)))

  return node
}

/** Лицо того, кто написал: у человека - буква имени, у ИИ - его значок в цвете страницы. */
export const faceOf = (message: Message) =>
  sideOf(message) === 'ai'
    ? el('i', { className: 'cm-face is-ai', innerHTML: glyph(aiSign(message.ai), 18) })
    : face(message.by)

export const whenOf = (time: number, lang: Lang) => {
  const minutes = Math.min(0, Math.round((time - Date.now()) / 60_000))
  const relative = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' })
  if (minutes > -60) return relative.format(minutes, 'minute')
  if (minutes > -60 * 24) return relative.format(Math.round(minutes / 60), 'hour')

  return new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short' }).format(time)
}
