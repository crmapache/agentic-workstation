import { artifactLink } from '@shared/artifact-link'
import { meetingLink } from '@shared/meeting-link'
import type { DraftChip, DraftToken } from '@shared/message-draft'
import { CHIP_KINDS, isPastedImage } from '@shared/message-draft'
import { noticeLink } from '@shared/notice-link'
import { isProviderId } from '@shared/providers'
import { cardLink, groupLink } from '@shared/tracker-link'

import type { ClipboardPicture } from '../../lib/draft-clipboard'
import { tokensHtml, PICTURES_ATTRIBUTE, CLIPBOARD_ATTRIBUTE } from '../../lib/draft-clipboard'
import { spelledTokens } from './continue-chip.utils'
import { tokensText } from './draft.utils'

/**
 * Поле ввода в буфере обмена. Модели вложение - «@путь» или «[Image #3]», а человек
 * уносит копию в задачу, чат, терминал: там нужен сам путь. Рядом с текстом в text/html
 * едет полное описание кусков с байтами картинок (lib/draft-clipboard) - из него при вставке
 * чипы восстанавливаются живыми, и после перезапуска IDE тоже.
 */

/** Вложение в буфере: путь, а не подпись и не синтаксис поля. */
export const clipboardText = (token: DraftToken): string => {
  if (token.kind === 'text') return token.value

  const { chip } = token

  if (chip.kind === 'cmd') return `/${chip.value}`
  if (chip.kind === 'quote' || chip.kind === 'paste' || chip.kind === 'overlap') {
    return chip.text ?? ''
  }
  // Карточка, группа, встреча и уведомление - ссылкой: её понимает чат IDE, а текст в чате или
  // задаче - лишняя простыня.
  if (chip.kind === 'card') return cardLink(chip.value)
  if (chip.kind === 'group') return groupLink(chip.value)
  if (chip.kind === 'meeting') return meetingLink(chip.value)
  if (chip.kind === 'notice') return noticeLink(chip.value)
  if (chip.kind === 'artifact') return artifactLink(chip.value)
  if (chip.kind === 'ref') {
    const place = chip.range ? `${chip.value} (${chip.range})` : chip.value

    return chip.text === undefined ? place : `${place}\n${chip.text}\n`
  }
  // Байты из буфера: путь, куда их записали, а не записали - хотя бы номер.
  if (chip.data) return chip.path || `[${chip.value}]`

  return chip.value
}

export const clipboardTextOf = (tokens: readonly DraftToken[]): string =>
  tokens.map(clipboardText).join('')

/**
 * Что кладётся в text/html: куски и тот же текст, что увидит модель; у картинок отправленного
 * сообщения - их места в журнале, по ним вставка достанет байты. Чип «продолжить» - словом
 * (ADR 0165): чипом он живёт только в поле своего разговора.
 */
export const clipboardHtml = (
  tokens: readonly DraftToken[],
  pictures: readonly ClipboardPicture[] = [],
): string => {
  const spelled = spelledTokens(tokens)

  return tokensHtml(spelled, tokensText(spelled), pictures)
}

const DATA_URL = /^data:image\/[\w+.-]+;base64,[A-Za-z0-9+/]+=*$/

const isChip = (value: unknown): value is DraftChip => {
  if (typeof value !== 'object' || value === null) return false

  const chip = value as Record<string, unknown>
  const fields = ['range', 'data', 'path', 'text', 'source'] as const

  if (typeof chip['value'] !== 'string') return false
  if (!CHIP_KINDS.some((kind) => kind === chip['kind'])) return false
  if (fields.some((field) => chip[field] !== undefined && typeof chip[field] !== 'string')) {
    return false
  }

  // Картинка с нечитаемыми байтами - сломана: вложения не будет, а чип бы его обещал.
  return chip['data'] === undefined || DATA_URL.test(chip['data'] as string)
}

const isToken = (value: unknown): value is DraftToken => {
  if (typeof value !== 'object' || value === null) return false

  const token = value as Record<string, unknown>

  return token['kind'] === 'text'
    ? typeof token['value'] === 'string'
    : token['kind'] === 'chip' && isChip(token['chip'])
}

/** Значение своего атрибута из text/html буфера; нет или битое - undefined. */
const attributeOf = (html: string, name: string): unknown => {
  const match = new RegExp(`${name}="([^"]*)"`).exec(html)

  if (!match?.[1]) return undefined

  try {
    return JSON.parse(decodeURIComponent(match[1]))
  } catch {
    return undefined
  }
}

/** Свои куски обратно из буфера; чужое или битое - null, вставка пойдёт простым текстом. */
export const clipboardTokens = (html: string): DraftToken[] | null => {
  const parsed = attributeOf(html, CLIPBOARD_ATTRIBUTE)

  return Array.isArray(parsed) && parsed.length > 0 && parsed.every(isToken) ? parsed : null
}

const isIndex = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0

/**
 * Места картинок рядом с кусками буфера (tokens - уже прочитанные clipboardTokens). Место
 * берётся, только если его кусок - вставленная картинка без байтов: остальное - чужое или
 * битое, и по нему главный процесс спрашивать незачем.
 */
export const clipboardPictures = (
  html: string,
  tokens: readonly DraftToken[],
): ClipboardPicture[] => {
  const parsed = attributeOf(html, PICTURES_ATTRIBUTE)

  if (!Array.isArray(parsed)) return []

  return parsed.filter((value: unknown): value is ClipboardPicture => {
    if (typeof value !== 'object' || value === null) return false

    const picture = value as Record<string, unknown>
    const token = isIndex(picture['at']) ? tokens[picture['at']] : undefined

    return (
      token?.kind === 'chip' &&
      isPastedImage(token.chip) &&
      !token.chip.data &&
      isProviderId(picture['provider']) &&
      typeof picture['conversationId'] === 'string' &&
      picture['conversationId'] !== '' &&
      typeof picture['messageId'] === 'string' &&
      picture['messageId'] !== '' &&
      isIndex(picture['image'])
    )
  })
}
