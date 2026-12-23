import { icon } from '../draw/html.ts'
import { el, say, nameIt, capNode, iconButton, scrollKind } from '../runtime/dom.ts'
import { dirOf } from '../words/interface.ts'
import { BLOCKS, isRange } from './anchors.ts'
import type { Marks } from './marks.ts'
import { shapeOf } from './ring.ts'
import { NEW } from './state.ts'
import type { Layer } from './state.ts'
import { isQuote } from './thread.ts'
import type { Place } from './thread.ts'

/**
 * Как человек показывает место: плюс на углу блока, кнопка у выделенного текста, выбор блока
 * стрелками или пальцем, нажатие по подсвеченной цитате.
 */
export interface Pointer {
  place(): void
  signature(): string
  hide(): void
  togglePicking(): void
  setLang(): void
}

const CHROME = '.cm-panel, .cm-toggle, .cm-layer, .cm-bubble, .lang, .jump, dialog'

export const pointerOf = (layer: Layer, marks: Marks): Pointer => {
  const { doc, anchors } = layer
  const { blocks, nameOf } = anchors
  const root = document.documentElement
  const { ghost } = marks
  let hovered: HTMLElement | null = null
  let picked: Place | null = null
  let isDown = false

  const name = capNode()
  const bubble = el(
    'button',
    { className: 'cm-bubble', type: 'button', innerHTML: icon('message-circle', 18) },
    name,
  )
  const plus = iconButton('plus', 'cm-plus', () => {
    if (!hovered) return
    const block = nameOf(hovered)
    const isSame =
      layer.active === NEW && layer.draft && !isQuote(layer.draft) && layer.draft.block === block
    // Второе нажатие по тому же плюсу закрывает пустой черновик.
    if (isSame && !layer.texts[NEW]?.trim()) {
      layer.release()
      layer.draw()
    } else layer.start({ block })
  })
  doc.append(bubble, plus)

  const placePlus = () => {
    if (!hovered) return
    const shape = shapeOf(hovered, doc)
    plus.style.translate = `${Math.round(shape.left - 13)}px ${Math.round(shape.top - 13)}px`
    if (ghost.isOn()) ghost.show(hovered)
  }
  const placeBubble = () => {
    const selection = getSelection()
    const box = selection?.rangeCount ? selection.getRangeAt(0).getBoundingClientRect() : null
    if (!box) return
    const page = doc.getBoundingClientRect()
    const edge = root.clientWidth - (layer.open && innerWidth > 760 ? 420 : 0)
    const above = box.top - bubble.offsetHeight - 10
    const x = Math.max(
      6,
      Math.min(edge - bubble.offsetWidth - 6, box.left + box.width / 2 - bubble.offsetWidth / 2),
    )
    const y = above > 6 ? above : Math.min(innerHeight - bubble.offsetHeight - 6, box.bottom + 10)
    bubble.style.translate = `${Math.round(x - page.left)}px ${Math.round(y - page.top)}px`
  }
  /** Курсор ушёл с блока: плюс прячется, а кнопка у выделенного текста остаётся. */
  const leaveBlock = () => {
    plus.classList.remove('is-on')
    hovered = null
    ghost.hide()
  }

  const stopPicking = () => {
    layer.picking = -1
    root.classList.remove('cm-picking')
  }
  // Выбор блока: одинаково мышью, пальцем и стрелками.
  const togglePicking = () => {
    if (layer.picking >= 0) stopPicking()
    else {
      layer.release()
      layer.picking = Math.max(
        0,
        blocks.findIndex((block) => block.getBoundingClientRect().top > 40),
      )
      plus.classList.remove('is-on')
      root.classList.add('cm-picking')
    }
    layer.draw()
  }

  const showBubble = () => {
    const selection = getSelection()
    const range = selection?.rangeCount && !selection.isCollapsed ? selection.getRangeAt(0) : null
    picked = range && doc.contains(range.commonAncestorContainer) ? anchors.quoteOf(range) : null
    const isOn = Boolean(picked) && !isDown
    if (isOn) placeBubble()
    bubble.classList.toggle('is-on', isOn)
  }
  bubble.onpointerdown = (event) => event.preventDefault()
  bubble.onclick = () => {
    if (picked) layer.start(picked)
  }

  /** Блок, чей плюс стоит под курсором: человек помнит, где он бывает, и ведёт мышь сразу туда. */
  const cornerBlock = (x: number, y: number) => {
    const page = doc.getBoundingClientRect()
    let best: { block: HTMLElement; far: number } | null = null
    for (const block of blocks) {
      const box = block.getBoundingClientRect()
      if (x < box.left - 34 || x > box.left + 30 || y < box.top - 34 || y > box.top + 40) continue
      const shape = shapeOf(block, doc)
      const far = Math.max(
        Math.abs(x - page.left - shape.left - 2),
        Math.abs(y - page.top - shape.top - 2),
      )
      if (far <= 20 && far < (best?.far ?? Infinity)) best = { block, far }
    }

    return best?.block ?? null
  }

  const targetOf = (event: Event) => (event.target instanceof Element ? event.target : null)

  document.addEventListener('pointerdown', () => {
    isDown = true
  })
  for (const type of ['pointerup', 'pointercancel']) {
    document.addEventListener(type, () => {
      isDown = false
      setTimeout(showBubble)
    })
  }
  document.addEventListener('selectionchange', () => {
    if (!isDown) showBubble()
  })
  document.addEventListener('pointermove', (event) => {
    const target = targetOf(event)
    if (event.pointerType === 'touch' || !target) return
    if (layer.picking >= 0) {
      const at = blocks.indexOf(target.closest<HTMLElement>(BLOCKS) as HTMLElement)
      if (at >= 0 && at !== layer.picking) {
        layer.picking = at
        marks.draw(true)
      }

      return
    }
    if (isDown || target.closest('.cm-plus')) return
    const isOwn = !target.closest(CHROME)
    const over = isOwn && target.closest('.doc') ? target.closest<HTMLElement>(BLOCKS) : null
    const block = (isOwn ? cornerBlock(event.clientX, event.clientY) : null) ?? over
    if (!block) {
      if (!target.closest('main')) leaveBlock()

      return
    }
    if (block === hovered && plus.classList.contains('is-on')) return
    hovered = block
    placePlus()
    plus.classList.add('is-on')
  })
  document.addEventListener('pointerleave', leaveBlock)
  plus.onpointerenter = () => {
    if (hovered) ghost.show(hovered)
  }
  plus.onpointerleave = () => ghost.hide()

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !document.querySelector('dialog[open]')) {
      if (layer.picking >= 0) stopPicking()
      else if (layer.active) layer.release()
      else if (layer.open) layer.open = false
      else return
      layer.draw()

      return
    }
    if (layer.picking < 0) return
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key]
    const at = blocks[Math.min(blocks.length - 1, Math.max(0, layer.picking + (step ?? 0)))]
    if (step && at) {
      event.preventDefault()
      layer.picking = blocks.indexOf(at)
      at.scrollIntoView({ block: 'center', behavior: scrollKind() })
      marks.draw(true)
    }
    if (event.key === 'Enter' && at) {
      event.preventDefault()
      stopPicking()
      layer.start({ block: nameOf(at) })
    }
  })

  /** Ветка, по чьей подсвеченной цитате нажали. */
  const quoteAt = (x: number, y: number) =>
    layer.threads.find((one) => {
      if (one.resolved || !isQuote(one.at)) return false
      const spot = anchors.find(one.at)
      if (!spot || !isRange(spot)) return false

      return [...spot.getClientRects()].some(
        (box) => x >= box.left && x <= box.right && y >= box.top && y <= box.bottom,
      )
    })
  document.addEventListener(
    'click',
    (event) => {
      const target = targetOf(event)
      if (!target?.isConnected || target.closest(`${CHROME}, .cm-plus`)) return
      if (layer.picking >= 0) {
        event.preventDefault()
        event.stopPropagation()
        const block = target.closest<HTMLElement>(BLOCKS)
        stopPicking()
        if (block) layer.start({ block: nameOf(block) })
        else layer.draw()

        return
      }
      if (!getSelection()?.isCollapsed) return
      const hit = layer.shown ? quoteAt(event.clientX, event.clientY) : undefined
      if (hit && hit.id !== layer.active) return layer.focus(hit.id)
      // Клик мимо снимает выделение - и со своего блока, и с чужой ветки.
      if (!layer.active) return
      layer.release()
      layer.draw()
    },
    true,
  )

  return {
    place: () => {
      placePlus()
      if (bubble.classList.contains('is-on')) placeBubble()
    },
    signature: () => plus.style.translate,
    hide() {
      leaveBlock()
      bubble.classList.remove('is-on')
    },
    togglePicking,
    setLang() {
      bubble.lang = layer.lang
      bubble.dir = dirOf(layer.lang)
      say(name, layer.w.comment)
      nameIt(plus, layer.w.comment)
    },
  }
}
