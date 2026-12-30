import type { ClockFormat } from '@shared/clock'
import type { DraftToken, PicturePlace } from '@shared/message-draft'

import type { PictureSource } from '../picture.types'
import { chipPicture } from '../picture.utils'
import { clockLabel } from '../../../lib/dates.utils'
import { BREAK_ATTRIBUTE, PARAGRAPH_BREAK, TOKEN_ATTRIBUTE } from './UserMessage.constants'
import type { PickedTokens } from './UserMessage.types'

// Пустая строка - одна или несколько подряд, в том числе из одних пробелов.
const BLANK_LINES = /\n[^\S\n]*\n(?:[^\S\n]*\n)*/

/**
 * Кусок текста абзацами: граница - пустая строка. Одиночный перенос остаётся в абзаце,
 * пустая строка уходит целиком - на её месте лента ставит короткий зазор, а не высоту
 * целой строки.
 */
export const splitParagraphs = (text: string): string[] => text.split(BLANK_LINES)

/**
 * Начинает ли вложение строку сразу под другой: над ним зазор, иначе плашки строк подряд слипаются
 * рамками. После пустой строки зазор уже есть - абзаца.
 */
export const startsLineBelow = (tokens: readonly DraftToken[], index: number): boolean => {
  const previous = tokens[index - 1]

  return previous?.kind === 'text' && /(^|[^\n])\n$/.test(previous.value)
}

/** Время сообщения в шапке - по часам машины и формату IDE; 0 - время неизвестно, пусто. */
export const formatClock = (time: number, format: ClockFormat): string =>
  time <= 0 ? '' : clockLabel(time, format)

/**
 * Картинка за каждым чипом сообщения (null - не картинка). Вставленная, у которой нет
 * файла, берётся из строки сообщения в транскрипте - по её месту среди вставленных.
 */
export const messagePictures = (
  tokens: readonly DraftToken[],
  ordinals: readonly number[],
  conversationId: string,
  messageId: string,
): (PictureSource | null)[] =>
  tokens.map((token, index) => {
    if (token.kind !== 'chip') return null

    const image = ordinals[index] ?? -1
    const said: PicturePlace | null =
      image >= 0 && conversationId && messageId
        ? { kind: 'said', conversationId, messageId, image }
        : null

    return chipPicture(token.chip, said)
  })

/**
 * Что из сообщения попало в выделение - кусками, как в поле ввода: набранное - ровно в
 * границах выделения, вложение - целиком, если выделение его задело, зазор абзацев - пустой
 * строкой. null - копирует браузер: выделение выходит за сообщение, лежит внутри одного
 * вложения (строки раскрытой вставки) или вложений не задевает.
 */
export const pickedTokens = (
  root: HTMLElement,
  range: Range,
  tokens: readonly DraftToken[],
): PickedTokens | null => {
  const common = range.commonAncestorContainer
  const commonElement = common instanceof Element ? common : common.parentElement

  if (
    range.collapsed ||
    !root.contains(range.startContainer) ||
    !root.contains(range.endContainer)
  ) {
    return null
  }
  if (commonElement?.closest(`[${TOKEN_ATTRIBUTE}]`)) return null

  const picked: DraftToken[] = []
  const sources: number[] = []

  const pushText = (value: string) => {
    const last = picked.at(-1)

    if (!value) return
    if (last?.kind === 'text') {
      picked[picked.length - 1] = { kind: 'text', value: last.value + value }
    } else {
      picked.push({ kind: 'text', value })
      sources.push(-1)
    }
  }

  const visit = (node: Node) => {
    if (!range.intersectsNode(node)) return

    if (node instanceof Text) {
      const start = node === range.startContainer ? range.startOffset : 0
      const end = node === range.endContainer ? range.endOffset : node.data.length

      return pushText(node.data.slice(start, end))
    }

    // Подсказки (popover) - не текст сообщения; у значков (svg) текста нет.
    if (!(node instanceof HTMLElement) || node.hasAttribute('popover')) return

    const mark = node.getAttribute(TOKEN_ATTRIBUTE)
    const index = mark === null ? -1 : Number(mark)
    const token = tokens[index]

    if (token) {
      picked.push(token)
      sources.push(index)

      return
    }
    if (node.hasAttribute(BREAK_ATTRIBUTE)) return pushText(PARAGRAPH_BREAK)

    node.childNodes.forEach(visit)
  }

  root.childNodes.forEach(visit)

  return picked.some((token) => token.kind === 'chip') ? { tokens: picked, sources } : null
}
