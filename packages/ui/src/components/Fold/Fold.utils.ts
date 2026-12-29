import { FOLD_SLACK_PX } from './Fold.constants'
import type { FoldLines } from './Fold.types'

/** Высота видимой части текста, который обрезали стили (line-clamp у Toast); null - влез целиком. */
export const clampedHeight = (node: HTMLElement): number | null =>
  node.scrollHeight - node.clientHeight > FOLD_SLACK_PX ? node.clientHeight : null

/**
 * Высота первых целых строк, что влезают в потолок; null - текст короче. Потолок сам по себе резал
 * бы строку пополам: между абзацами и пунктами свои зазоры. line-clamp считает строки только у
 * сплошного текста, а здесь внутри бывают списки сеткой, код и колонки. Обрез - посередине между
 * последней целой строкой и первой не влезшей: рамка кода в строке выше неё не срезается.
 */
const wholeLines = (node: HTMLElement, lines: number): number | null => {
  const limit = Number.parseFloat(getComputedStyle(node).lineHeight) * lines

  if (node.scrollHeight - limit <= FOLD_SLACK_PX) return null

  const top = node.getBoundingClientRect().top - node.scrollTop
  const range = document.createRange()
  const texts = document.createTreeWalker(node, NodeFilter.SHOW_TEXT)
  let last = 0

  while (texts.nextNode()) {
    range.selectNodeContents(texts.currentNode)

    for (const rect of range.getClientRects()) {
      if (rect.height === 0) continue
      if (rect.bottom - top > limit) return last > 0 ? (last + rect.top - top) / 2 : limit

      last = Math.max(last, rect.bottom - top)
    }
  }

  return limit
}

/** Замер свёрнутого Fold по числу строк: функции постоянные, чтобы наблюдение не заводилось заново. */
export const FOLD_MEASURES: Readonly<Record<FoldLines, (node: HTMLElement) => number | null>> = {
  3: (node) => wholeLines(node, 3),
  6: (node) => wholeLines(node, 6),
  12: (node) => wholeLines(node, 12),
}
