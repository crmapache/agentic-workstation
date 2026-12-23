import type { Place } from './thread.ts'
import { isQuote } from './thread.ts'

/**
 * Место комментария на странице. Цитата хранится с соседними словами: одинаковый текст в другом
 * месте с ней не спутать. Блок - именем, а не номером.
 */
export const BLOCKS =
  '.stat, .figure, .callout, .node, .option, .steps > li, .timeline > li, .checks > li, .plain > li, .ranks > li, tbody tr, .body > p, .code, .quote, .pull, .numbered > li, .terms > div, .formula, .people > li, .facts > div, .rating > li, .plan, .proscons > div, .card-item, .picture, .sound, .link-card, .files > li, .file-tree, .faq-item, .chat-log > li, .schema > div, .endpoint, .pins li, .screen, .swatches > button, .summary li, .prose > p, .between > p, .notes > li'

const AROUND = 32

export type Spot = HTMLElement | Range
export const isRange = (spot: Spot): spot is Range => spot instanceof Range

export interface Anchors {
  blocks: HTMLElement[]
  find: (at: Place) => Spot | null
  quoteOf: (range: Range) => Place | null
  nameOf: (block: HTMLElement) => string
}

const same = (a: string, b: string, isFromEnd: boolean) => {
  const most = Math.min(a.length, b.length)
  let count = 0
  while (
    count < most &&
    (isFromEnd ? a.at(-1 - count) === b.at(-1 - count) : a[count] === b[count])
  )
    count++

  return count
}

const titleOf = (block: HTMLElement) =>
  (block.querySelector('figcaption b, .stat-label, h3, b, td')?.textContent ?? block.textContent)
    .trim()
    .slice(0, 60) || 'block'

export const anchorsOf = (root: HTMLElement): Anchors => {
  const nodes: [node: Text, start: number][] = []
  let text = ''
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) =>
      !node.textContent?.trim() ||
      node.parentElement?.closest('[hidden], .cm-layer, .lang, .page-foot')
        ? NodeFilter.FILTER_REJECT
        : NodeFilter.FILTER_ACCEPT,
  })
  while (walker.nextNode()) {
    const node = walker.currentNode as Text
    nodes.push([node, text.length])
    text += node.data
  }

  const blocks = [...root.querySelectorAll<HTMLElement>(BLOCKS)]
  const names = new Map<HTMLElement, string>()
  const seen = new Map<string, number>()
  for (const block of blocks) {
    const title = titleOf(block)
    const count = (seen.get(title) ?? 0) + 1
    seen.set(title, count)
    names.set(block, count > 1 ? `${title}#${count}` : title)
  }

  const rangeAt = (from: number, to: number) => {
    const point = (position: number, isEnd: boolean): [Text, number] | null => {
      const found = nodes.findLast(([, start]) => (isEnd ? start < position : start <= position))

      return found ? [found[0], position - found[1]] : null
    }
    const start = point(from, false)
    const end = point(to, true)
    if (!start || !end) return null
    const range = document.createRange()
    range.setStart(...start)
    range.setEnd(...end)

    return range
  }

  /** Выделение человека - кусок того же сплошного текста: ячейки и абзацы переходит свободно. */
  const quoteOf = (range: Range): Place | null => {
    let from = -1
    let to = -1
    for (const [node, start] of nodes) {
      if (!range.intersectsNode(node)) continue
      const a = node === range.startContainer ? range.startOffset : 0
      const b = node === range.endContainer ? range.endOffset : node.data.length
      if (b <= a) continue
      if (from < 0) from = start + a
      to = start + b
    }
    while (from < to && /\s/.test(text[from] ?? '')) from++
    while (to > from && /\s/.test(text[to - 1] ?? '')) to--
    if (to <= from || to - from > 1000) return null

    return {
      quote: text.slice(from, to),
      before: text.slice(Math.max(0, from - AROUND), from),
      after: text.slice(to, to + AROUND),
    }
  }

  const find = (at: Place): Spot | null => {
    if (!isQuote(at)) return blocks.find((block) => names.get(block) === at.block) ?? null
    let best: { start: number; score: number } | null = null
    let count = 0
    for (let i = text.indexOf(at.quote); i >= 0; i = text.indexOf(at.quote, i + 1)) {
      const end = i + at.quote.length
      const score =
        same(text.slice(Math.max(0, i - AROUND), i), at.before ?? '', true) +
        same(text.slice(end, end + AROUND), at.after ?? '', false)
      count++
      if (!best || score > best.score) best = { start: i, score }
    }
    // Нашлось несколько одинаковых мест, а соседние слова не помогли - честнее отвязать.
    if (!best || (count > 1 && best.score < 4)) return null

    return rangeAt(best.start, best.start + at.quote.length)
  }

  return { blocks, find, quoteOf, nameOf: (block) => names.get(block) ?? 'block' }
}
