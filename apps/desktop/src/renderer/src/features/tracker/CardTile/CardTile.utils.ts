import { descriptionPieces } from '../CardModal/CardModal.utils'
import type { CardPreview } from './CardTile.types'

/** Знаки, которыми строка держалась за вынутый адрес: «Сценарий Task to Prod: <адрес>». */
const LINK_LEAD = /[\s:\u2013\u2014-]+$/

/** Хост адреса для метки, без «www.»; адрес не разбирается - пусто, метки не будет. */
const hostOf = (link: string): string => {
  try {
    return new URL(link).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

/**
 * Начало описания для плитки (ADR 0183): адреса вынуты из текста - длинная ссылка Notion съедала
 * строки превью, - а вместо них хост первого из них для метки ссылки. Строка, где был один адрес,
 * уходит целиком; `код` и **жирное** - просто текстом. Полное описание с живыми ссылками - в окне.
 */
export const cardPreview = (description: string): CardPreview => {
  const links: string[] = []
  const lines = description.split('\n').flatMap((line) => {
    const pieces = descriptionPieces(line)

    if (!pieces.some((piece) => piece.kind === 'link')) {
      return [pieces.map((piece) => piece.text).join('')]
    }

    const rest = pieces
      .map((piece) => {
        if (piece.kind !== 'link') return piece.text

        if (!links.includes(piece.text)) links.push(piece.text)

        return ''
      })
      .join('')
      .replace(/ {2,}/g, ' ')
      .replace(/ +([,.;:!?)])/g, '$1')
      .replace(LINK_LEAD, '')

    return rest.trim() ? [rest] : []
  })
  const text = lines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  const [first = ''] = links
  const host = hostOf(first)

  return { text, host: host || null, more: host ? links.length - 1 : 0 }
}
