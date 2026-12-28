import { icon } from '../draw/html.ts'
import { el, say, nameIt, capNode, setFold, foldNode, iconButton } from '../runtime/dom.ts'
import { enter, leave } from '../runtime/motion.ts'
import { dirOf } from '../words/interface.ts'
import { cardOf, draftOf } from './card.ts'
import type { Card } from './card.ts'
import { NEW } from './state.ts'
import type { Layer } from './state.ts'
import type { Thread } from './thread.ts'

/** Панель справа: вкладки «открытые» и «решённые», карточки веток, выбор блока, кнопка на странице. */
const TABS = ['open', 'done'] as const

export interface Panel {
  toggle: HTMLButtonElement
  /** Карточка ветки или черновика: туда уходит фокус и прокрутка. */
  card(id: string): { node: HTMLElement; composer: { focus(): void } } | null
  setLang(): void
  update(): void
}

export const panelOf = (layer: Layer, onPick: () => void): Panel => {
  const title = capNode()
  const count = capNode()
  const close = () => {
    layer.open = false
    layer.release()
    layer.picking = -1
    layer.draw()
    toggle.focus({ preventScroll: true })
  }
  const closeButton = iconButton('x', 'cm-round', close)
  const tabNodes = TABS.map((tab) => {
    const name = capNode()
    const number = capNode('', 'cm-num')
    const open = () => {
      layer.tab = tab
      layer.draw()
    }

    return {
      tab,
      name,
      number,
      node: el('button', { type: 'button', onclick: open }, name, number),
    }
  })
  const tabs = el('div', { className: 'cm-tabs' }, el('i'), ...tabNodes.map((one) => one.node))
  const hint = el('p')
  hint.setAttribute('role', 'status')
  const hintFold = foldNode(
    el('div', { className: 'cm-hint', innerHTML: icon('crosshair', 18) }, hint),
  )
  const pages = TABS.map((tab) => {
    const text = el('p')
    const sign = icon(tab === 'open' ? 'message-circle' : 'check-check', 20)
    const empty = el(
      'div',
      { className: 'cm-empty' },
      el('span', { className: 'chip', innerHTML: sign }),
      text,
    )

    return { tab, text, empty, node: el('div', { className: 'cm-page' }, empty) }
  })
  const marks = el('input', { type: 'checkbox', className: 'switch' })
  marks.setAttribute('role', 'switch')
  marks.onchange = () => {
    layer.shown = marks.checked
    layer.draw()
  }
  const marksName = capNode()
  const pickName = capNode()
  const pickButton = el(
    'button',
    { type: 'button', className: 'cm-pick', innerHTML: icon('crosshair', 17), onclick: onPick },
    pickName,
  )
  const allName = capNode()
  const sendAll = () =>
    layer.host.toChat?.(layer.threads.filter((one) => !one.resolved).map((one) => one.id))
  const allButton = el(
    'button',
    {
      type: 'button',
      className: 'cm-all',
      innerHTML: icon('send-horizontal', 16),
      onclick: sendAll,
    },
    allName,
  )
  const grow = () => el('span', { className: 'cm-grow' })
  const node = el(
    'aside',
    { className: 'cm-panel' },
    el(
      'header',
      { className: 'cm-head' },
      el('div', { className: 'cm-title' }, title, el('b', {}, count), grow(), closeButton),
      tabs,
    ),
    hintFold,
    el('div', { className: 'cm-pages' }, ...pages.map((page) => page.node)),
    el(
      'footer',
      { className: 'cm-foot' },
      el('label', {}, marks, marksName),
      grow(),
      pickButton,
      layer.host.toChat && allButton,
    ),
  )
  const toggleName = capNode()
  const toggleCount = capNode()
  const show = () => {
    const [waiting] = layer.fresh.threads()
    if (waiting) return layer.visit(waiting.id)
    layer.open = true
    layer.draw()
  }
  const toggle = el(
    'button',
    {
      className: 'cm-toggle',
      type: 'button',
      innerHTML: icon('message-circle', 18),
      onclick: show,
    },
    toggleName,
    el('b', {}, toggleCount),
  )
  document.body.append(toggle, node)

  const cards = new Map<string, Card<Thread>>()
  let draft: ReturnType<typeof draftOf> | null = null

  const topOf = (thread: Thread) => {
    const spot = layer.anchors.find(thread.at)
    if (!spot) return Number.MAX_SAFE_INTEGER

    return spot.getBoundingClientRect().top
  }

  const drawDraft = () => {
    if (draft && draft.at !== layer.draft) {
      leave(draft.node)
      draft = null
    }
    if (layer.draft && !draft) {
      draft = draftOf(layer, layer.draft)
      pages[0]?.node.prepend(draft.node)
      draft.update()
      if (layer.open) enter(draft.node)
    }
    draft?.update()
  }

  const drawCards = () => {
    for (const [id, card] of cards) {
      if (layer.threads.some((one) => one.id === id)) continue
      leave(card.node)
      cards.delete(id)
    }
    const place = new Map(layer.threads.map((one) => [one.id, topOf(one)]))
    for (const page of pages) {
      const isDone = page.tab === 'done'
      const list = layer.threads
        .filter((one) => Boolean(one.resolved) === isDone)
        .sort((a, b) => (place.get(a.id) ?? 0) - (place.get(b.id) ?? 0))
      let before: HTMLElement = page.empty
      for (const thread of list.toReversed()) {
        let card = cards.get(thread.id)
        // Решили или открыли снова: из одного списка уходит, во втором появляется.
        if (card?.node.parentElement && card.node.parentElement !== page.node) {
          leave(card.node)
          card = undefined
        }
        if (!card) {
          card = cardOf(layer, thread)
          cards.set(thread.id, card)
        }
        const isPlaced = card.node.parentElement === page.node
        if (!isPlaced || card.node.nextElementSibling !== before)
          page.node.insertBefore(card.node, before)
        card.update(thread)
        if (!isPlaced && node.classList.contains('is-ready')) enter(card.node)
        before = card.node
      }
      page.node.classList.toggle('is-empty', !list.length && !(page.tab === 'open' && layer.draft))
    }
  }

  return {
    toggle,
    card: (id) => (id === NEW ? draft : (cards.get(id) ?? null)),
    setLang() {
      for (const one of [node, toggle]) {
        one.lang = layer.lang
        one.dir = dirOf(layer.lang)
      }
      node.setAttribute('aria-label', layer.w.comments)
    },
    update() {
      const { w, open, tab, threads, picking } = layer
      const opened = threads.filter((one) => !one.resolved).length
      const isPicking = picking >= 0
      document.documentElement.classList.toggle('cm-open', open)
      node.classList.toggle('is-open', open)
      node.inert = !open
      toggle.classList.toggle('is-off', open)
      toggle.inert = open
      const waiting = layer.fresh.threads().length
      toggle.classList.toggle('is-fresh', waiting > 0)
      toggle.classList.toggle('is-empty', !opened && !waiting)
      say(title, w.comments)
      say(count, threads.length)
      say(toggleName, waiting ? w.freshAnswers : w.comments)
      say(toggleCount, waiting || opened)
      nameIt(closeButton, w.close)
      tabs.dataset.tab = tab
      for (const one of tabNodes) {
        say(one.name, one.tab === 'open' ? w.open : w.done)
        say(one.number, one.tab === 'open' ? opened : threads.length - opened)
        one.node.setAttribute('aria-pressed', String(tab === one.tab))
      }
      for (const page of pages) {
        page.node.classList.toggle('is-shown', tab === page.tab)
        page.node.inert = tab !== page.tab
        say(page.text, page.tab === 'open' ? w.none : w.noneDone)
      }
      say(hint, w.picking)
      setFold(hintFold, isPicking)
      say(marksName, w.marks)
      marks.checked = layer.shown
      say(pickName, isPicking ? w.cancel : w.pick)
      pickButton.classList.toggle('is-on', isPicking)
      say(allName, w.allChat)
      allButton.disabled = !opened
      drawDraft()
      drawCards()
      requestAnimationFrame(() => node.classList.add('is-ready'))
    },
  }
}
