import type { TipRow } from '../draw/html.ts'
import { el } from './dom.ts'

/** Подсказка графиков: одна на страницу, показывается и мышью, и с клавиатуры. */
export const mountTip = () => {
  const tip = el('div', { className: 'tip' })
  tip.setAttribute('role', 'tooltip')
  document.body.append(tip)

  const show = (target: HTMLElement) => {
    const [head, rows] = JSON.parse(target.dataset.tip ?? '["", []]') as [string, TipRow[]]
    tip.replaceChildren(el('b', { textContent: head }))
    for (const [tone, name, value] of rows) {
      const dot = el('i')
      dot.style.background = `var(--${tone})`
      tip.append(
        el('div', {}, dot, el('span', { textContent: name }), el('em', { textContent: value })),
      )
    }
    const box = target.getBoundingClientRect()
    const x = Math.min(
      innerWidth - tip.offsetWidth - 8,
      Math.max(8, box.left + box.width / 2 - tip.offsetWidth / 2),
    )
    const above = box.top - tip.offsetHeight - 10
    // Первый показ - сразу на месте, дальше подсказка переезжает от столбца к столбцу.
    tip.classList.toggle('is-gliding', tip.classList.contains('is-on'))
    tip.style.translate = `${Math.round(x)}px ${Math.round(above > 8 ? above : box.bottom + 10)}px`
    tip.classList.add('is-on')
  }
  const hide = () => tip.classList.remove('is-on', 'is-gliding')
  const targetOf = (event: Event) =>
    event.target instanceof Element ? event.target.closest<HTMLElement>('[data-tip]') : null

  document.addEventListener('pointerover', (event) => {
    const target = targetOf(event)
    if (target) show(target)
    else hide()
  })
  // После прокрутки под неподвижным курсором подсказка погасла: первое же движение возвращает её.
  document.addEventListener('pointermove', (event) => {
    const target = targetOf(event)
    if (target && !tip.classList.contains('is-on')) show(target)
  })
  document.addEventListener('focusin', (event) => {
    const target = targetOf(event)
    if (target) show(target)
  })
  document.addEventListener('focusout', hide)
  document.addEventListener('scroll', hide, true)
}
