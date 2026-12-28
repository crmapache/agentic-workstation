import { el, say, capNode } from '../runtime/dom.ts'
import { isRange } from './anchors.ts'
import type { Spot } from './anchors.ts'
import { face, faceOf } from './face.ts'
import { ringOf, shapeOf } from './ring.ts'
import type { Ring } from './ring.ts'
import { NEW } from './state.ts'
import type { Layer } from './state.ts'
import { isQuote } from './thread.ts'
import type { Thread } from './thread.ts'

/** Метки веток на странице, подсветка цитат и контур выбранного блока. */
export interface Marks {
  ghost: Ring
  /** isGlide - контур переезжает к новому блоку, а не встаёт сразу. */
  draw: (isGlide?: boolean) => void
  /** Где сейчас всё стоит: пока меняется, слой перерисовывает метки каждый кадр. */
  signature: () => string
}

const hostOf = (spot: Spot, main: HTMLElement) =>
  (isRange(spot) ? spot.startContainer.parentElement : spot)?.closest<HTMLElement>(
    'section, .stat, .cover, .prose',
  ) ?? main

const paint = (name: string, ranges: Range[]) => {
  if (!('highlights' in CSS)) return
  CSS.highlights.set(name, new Highlight(...ranges))
}

export const marksOf = (layer: Layer): Marks => {
  const { doc, ground, anchors } = layer
  const root = document.documentElement
  const main = doc.querySelector('main') ?? doc
  const ring = ringOf('is-chosen', ground, doc)
  const ghost = ringOf('is-ghost', ground, doc)
  const pins = new Map<string, { node: HTMLButtonElement; number: HTMLElement }>()
  let chosen: HTMLElement | null = null

  const pinOf = (thread: Thread) => {
    const number = capNode()
    const [first] = thread.messages
    const press = () => {
      if (layer.active !== thread.id) return layer.focus(thread.id)
      layer.release()
      layer.draw()
    }
    const node = el(
      'button',
      { type: 'button', className: 'cm-pin', onclick: press },
      first ? faceOf(first) : face('?'),
      el('b', {}, number),
    )
    node.onpointerenter = () => {
      const spot = anchors.find(thread.at)
      if (spot && !isRange(spot) && layer.active !== thread.id) ghost.show(spot)
    }
    node.onpointerleave = () => ghost.hide()
    ground.append(node)

    return { node, number }
  }

  /** Метка блока сидит на углу его контура, метка цитаты - на краю плитки, у своей строки. */
  const placeOf = (spot: Spot, host: HTMLElement, page: DOMRect): [number, number] => {
    if (isRange(spot)) {
      const line = spot.getClientRects()[0] ?? spot.getBoundingClientRect()
      const x = host.getBoundingClientRect().right - page.left + (host.matches('.prose') ? 16 : -15)

      return [x, line.top + line.height / 2 - page.top - 15]
    }
    const shape = shapeOf(spot, doc)
    const wrap = spot.closest('.table-wrap')
    if (wrap)
      return [wrap.getBoundingClientRect().right - page.left - 3, shape.top + shape.height / 2 - 15]

    return [shape.left + shape.width - 18, shape.top - 12]
  }

  const drawPin = (
    thread: Thread,
    spot: Spot,
    host: HTMLElement,
    page: DOMRect,
    taken: [number, number][],
    fresh: ReadonlySet<string>,
  ) => {
    const pin = pins.get(thread.id) ?? pinOf(thread)
    pins.set(thread.id, pin)
    const { node, number } = pin
    const count = thread.messages.length
    node.setAttribute(
      'aria-label',
      `${thread.messages[0]?.by ?? ''}: ${thread.messages[0]?.text ?? ''}`,
    )
    node.classList.toggle('is-active', thread.id === layer.active && layer.open)
    node.classList.toggle('is-many', count > 1)
    node.classList.toggle('is-fresh', fresh.has(thread.id))
    say(number, count)
    const place = placeOf(spot, host, page)
    const [x] = place
    let [, y] = place
    while (taken.some(([a, b]) => Math.abs(a - x) < 32 && Math.abs(b - y) < 34)) y += 4
    taken.push([x, y])
    node.style.left = `${Math.max(2, Math.min(x, page.width - (count > 1 ? 37 : 30)))}px`
    node.style.top = `${y}px`
    if (node.classList.contains('is-on')) return
    void node.offsetWidth
    node.classList.add('is-on')
  }

  const dropPins = (used: Set<string>) => {
    for (const [id, { node }] of pins) {
      if (used.has(id)) continue
      node.classList.remove('is-on')
      if (layer.threads.some((one) => one.id === id)) continue
      pins.delete(id)
      setTimeout(() => node.remove(), 240)
    }
  }

  const draw = (isGlide = false) => {
    const page = doc.getBoundingClientRect()
    const quotes: Range[] = []
    const strong: Range[] = []
    const taken: [number, number][] = []
    const used = new Set<string>()
    const fresh = new Set(layer.fresh.threads().map((one) => one.id))
    let target: HTMLElement | null = null
    for (const thread of layer.threads) {
      const isActive = thread.id === layer.active && layer.open
      if (!isActive && (thread.resolved || !layer.shown)) continue
      const spot = anchors.find(thread.at)
      if (!spot) continue
      const host = hostOf(spot, main)
      // Плитка ещё не показалась - и метка подождёт вместе с ней.
      const isHidden = host.matches('section, .stat') && !host.classList.contains('is-in')
      if (root.classList.contains('is-live') && isHidden) continue
      if (isRange(spot)) (isActive ? strong : quotes).push(spot)
      else if (isActive) target = spot
      // В статье на телефоне полей нет: ветку открывает сама подсвеченная цитата.
      if (isQuote(thread.at) && host.matches('.prose') && innerWidth <= 760) continue
      used.add(thread.id)
      drawPin(thread, spot, host, page, taken, fresh)
    }
    dropPins(used)
    if (layer.draft && layer.active === NEW && layer.open) {
      const spot = anchors.find(layer.draft)
      if (spot && isRange(spot)) strong.push(spot)
      else if (spot) target = spot
    }
    if (layer.picking >= 0) target = anchors.blocks[layer.picking] ?? null
    if (target) {
      ring.show(target, isGlide)
      if (target !== chosen) ghost.hide()
    } else ring.hide()
    chosen = target
    root.style.setProperty('--hl', strong.length ? '62%' : '26%')
    paint('cm', quotes)
    paint('cm-active', strong)
  }

  return {
    ghost,
    draw,
    signature: () =>
      [ring.at(), ghost.at(), ...[...pins.values()].map(({ node }) => node.style.cssText)].join(),
  }
}
