import { all, EASE, isCalm } from './dom.ts'

/**
 * Движение страницы. Плитки проявляются по мере появления на экране, данные в них вырастают. Без
 * движения - замеры (?still) и просьба системы «меньше движения».
 */
const STAGGERED =
  '.people, .facts, .files, .plans, .board, .board-col, .gallery, .numbered, .terms, .faq, .cols, .steps, .timeline, .ranks, .checks, .flow-path, .lane, tbody, .compare, .share-rows, .pair'

/**
 * Доиграло ли появление (бегущий пунктир дороги не в счёт - он не кончается). Страницу спрятали посреди
 * него - браузер его отменил, и это тоже конец.
 */
const played = (node: Element) =>
  Promise.allSettled(
    node
      .getAnimations({ subtree: true })
      .filter((one) => one.effect?.getComputedTiming().endTime !== Number.POSITIVE_INFINITY)
      .map((one) => one.finished),
  )

const number = (node: Element, value: number) =>
  (node as HTMLElement).style.setProperty('--i', String(value))

export const mountMotion = (onSettled: () => void) => {
  const root = document.documentElement
  if (isCalm()) return root.classList.add('is-still')
  root.classList.add('is-live', 'is-fresh')
  void played(root).then(() => root.classList.remove('is-fresh'))
  // Порядковый номер каждому, кто появляется по очереди.
  for (const group of all(document, STAGGERED)) [...group.children].forEach(number)
  for (const heat of all(document, '.heat')) {
    const across = Number(heat.style.getPropertyValue('--cols')) || 1
    ;[...heat.querySelectorAll('i')].forEach((cell, i) =>
      number(cell, (i % across) + Math.floor(i / across)),
    )
  }
  for (const mark of all(document, '.profile .mark'))
    number(mark, Number.parseFloat(mark.style.left) / 7)

  const tiles = all(document, '.stat, main > section, .group')
  const reveal = (tile: HTMLElement, order: number) => {
    tile.style.setProperty('--d', `${Math.min(order, 7) * 55}ms`)
    tile.classList.add('is-in', 'is-new')
    void played(tile).then(() => tile.classList.remove('is-new'))
    tile.addEventListener('transitionend', (event) => {
      if (event.target === tile && event.propertyName === 'translate') onSettled()
    })
  }
  const watch = new IntersectionObserver(
    (entries) =>
      entries
        .filter((entry) => entry.isIntersecting)
        .forEach((entry, i) => {
          reveal(entry.target as HTMLElement, i)
          watch.unobserve(entry.target)
        }),
    { rootMargin: '0px 0px -5% 0px', threshold: 0.05 },
  )
  for (const tile of tiles) watch.observe(tile)
  // Строки внутри плитки доезжают позже неё: контур и метки встают по их настоящему месту.
  document.querySelector('main')?.addEventListener('animationend', (event) => {
    if (event.animationName === 'rise') onSettled()
  })
  addEventListener('beforeprint', () => tiles.forEach((tile) => tile.classList.add('is-in')))
}

const SHAKE = ['0', '-5px', '4px', '-2px', '0'].map((translate) => ({ translate }))

/** Не вышло: коротко качнуть то, что нажали. */
export const shake = (node: HTMLElement) => node.animate(SHAKE, { duration: 260 })

/** Появление и уход строки списка: высота, прозрачность и отступ вместе, соседи едут плавно. */
export const enter = (node: HTMLElement) => {
  if (isCalm() || !node.isConnected) return
  const { height } = node.getBoundingClientRect()
  const { marginTop } = getComputedStyle(node)
  node.animate(
    [
      { height: 0, marginTop: 0, opacity: 0, scale: 0.97, overflow: 'clip' },
      { height: `${height}px`, marginTop, opacity: 1, scale: 1, overflow: 'clip' },
    ],
    { duration: 340, easing: EASE },
  )
}

export const leave = (node: HTMLElement) => {
  if (isCalm() || !node.isConnected) return node.remove()
  node.inert = true
  const { height } = node.getBoundingClientRect()
  const { marginTop } = getComputedStyle(node)
  const gone = node.animate(
    [
      { height: `${height}px`, marginTop, opacity: 1, overflow: 'clip' },
      { height: 0, marginTop: 0, opacity: 0, scale: 0.97, overflow: 'clip' },
    ],
    { duration: 260, easing: EASE },
  )
  void gone.finished.finally(() => node.remove())
}
