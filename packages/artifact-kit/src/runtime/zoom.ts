import { esc, icon } from '../draw/html.ts'
import type { ContentWords } from '../words/content.ts'
import { el, all, isCalm } from './dom.ts'

const later = (ms: number, run: () => void) => (isCalm() ? run() : void setTimeout(run, ms))

/** Картинка во весь экран: листается стрелками внутри своей галереи. */
export const zoom = (button: HTMLElement, words: ContentWords) => {
  const host = button.closest('.gallery') ?? button.parentElement
  const pictures = host ? all(host, '[data-zoom]') : [button]
  let at = Math.max(0, pictures.indexOf(button))
  const arrows =
    pictures.length > 1
      ? `<button type="button" class="zoom-left" aria-label="${esc(words.prev)}">${icon('chevron-left', 22)}</button><button type="button" class="zoom-right" aria-label="${esc(words.next)}">${icon('chevron-right', 22)}</button>`
      : ''
  const box = el('dialog', {
    className: 'zoom',
    innerHTML: `<div class="zoom-art"></div><p></p><button type="button" class="zoom-close" aria-label="${esc(words.close)}">${icon('x', 20)}</button>${arrows}`,
  })
  const art = box.querySelector<HTMLElement>('.zoom-art')
  const caption = box.querySelector('p')

  const show = (to: number, from?: number) => {
    at = (to + pictures.length) % pictures.length
    const picture = pictures[at]
    const image = picture?.querySelector('img')
    if (!art || !image) return
    const large = image.cloneNode() as HTMLImageElement
    large.loading = 'eager'
    art.replaceChildren(large)
    if (caption) caption.textContent = picture?.dataset.zoom ?? ''
    // Листаем - картинка приходит с той стороны, куда листали.
    art.classList.toggle('is-turning', from !== undefined)
    art.style.setProperty('--from', `${(from ?? 0) * 26}px`)
  }

  let isLeaving = false
  // Уходит по очереди: сначала картинка, следом фон, и только потом закрывается само окно.
  const leave = () => {
    if (isLeaving) return
    isLeaving = true
    box.classList.remove('is-shown')
    later(170, () => {
      box.classList.remove('is-on')
      later(340, () => {
        box.close()
        box.remove()
        button.focus({ preventScroll: true })
      })
    })
  }

  show(at)
  document.body.append(box)
  const press = (selector: string, run: () => void) => {
    const node = box.querySelector<HTMLElement>(selector)
    if (node) node.onclick = run
  }
  press('.zoom-close', leave)
  press('.zoom-left', () => show(at - 1, -1))
  press('.zoom-right', () => show(at + 1, 1))
  box.onkeydown = (event) => {
    if (pictures.length < 2) return
    if (event.key === 'ArrowLeft') show(at - 1, -1)
    if (event.key === 'ArrowRight') show(at + 1, 1)
  }
  box.onclick = (event) => {
    if (event.target === box || event.target === art) leave()
  }
  box.oncancel = (event) => {
    event.preventDefault()
    leave()
  }
  box.showModal()
  requestAnimationFrame(() => {
    box.classList.add('is-on')
    later(90, () => {
      if (!isLeaving) box.classList.add('is-shown')
    })
  })
}
