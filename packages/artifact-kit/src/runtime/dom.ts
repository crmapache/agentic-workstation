import { icon } from '../draw/html.ts'
import { isLower } from '../draw/html.ts'
import type { IconName } from '../draw/icon-names.ts'

/** Мелочи для поведения страницы: узлы, подписи, покой вместо движения. */
export const EASE = 'cubic-bezier(.2, .8, .2, 1)'

const prefersCalm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** Без движения: просьба системы или замер внешнего вида (`?still`). */
export const isCalm = () => prefersCalm() || document.documentElement.classList.contains('is-still')

export const scrollKind = (): ScrollBehavior => (isCalm() ? 'auto' : 'smooth')

export const all = <Node extends Element = HTMLElement>(root: ParentNode, selector: string) => [
  ...root.querySelectorAll<Node>(selector),
]

type Props<Tag extends keyof HTMLElementTagNameMap> = Partial<
  Omit<HTMLElementTagNameMap[Tag], 'style' | 'dataset' | 'children'>
>
type Child = Node | string | null | undefined | false

export const el = <Tag extends keyof HTMLElementTagNameMap>(
  tag: Tag,
  props: Props<Tag> = {},
  ...children: Child[]
): HTMLElementTagNameMap[Tag] => {
  const node = Object.assign(document.createElement(tag), props)
  node.append(...children.filter((child): child is Node | string => Boolean(child)))

  return node
}

/** Подпись, которая встаёт в ряд и в коробку серединой букв, а не рамкой строки. */
export const say = (node: HTMLElement, text: string | number) => {
  const value = String(text)
  if (node.textContent === value) return
  node.textContent = value
  if (!node.classList.contains('cap')) return
  if (isLower(value)) node.dataset.case = 'lower'
  else delete node.dataset.case
}

export const capNode = (text = '', className = '') => {
  const node = el('span', { className: `cap ${className}`.trim() })
  say(node, text)

  return node
}

export const iconButton = (name: IconName, className: string, onclick: () => void, size = 18) =>
  el('button', { type: 'button', className, onclick, innerHTML: icon(name, size) })

/** Сменить знак кнопки: новый всплывает на месте прежнего. */
export const putIcon = (button: HTMLElement, name: IconName, size: number) => {
  button.innerHTML = icon(name, size)
  if (isCalm()) return
  button.firstElementChild?.animate([{ opacity: 0, scale: 0.5 }, {}], {
    duration: 340,
    easing: 'cubic-bezier(.3, 1.45, .5, 1)',
  })
}

export const nameIt = (node: HTMLElement, text: string) => {
  node.title = text
  node.setAttribute('aria-label', text)
}

/** Складка: содержимое всегда в разметке, высота едет сама. */
export const foldNode = (...children: Child[]) => {
  const node = el('div', { className: 'fold' }, el('div', {}, ...children))
  node.inert = true

  return node
}

export const setFold = (node: HTMLElement, isOpen: boolean) => {
  node.classList.toggle('is-open', isOpen)
  node.inert = !isOpen
}

/** Хранилище страницы может быть выключено (частное окно, чужие настройки) - это не ошибка. */
export const kept = {
  read: (key: string) => {
    try {
      return localStorage.getItem(key)
    } catch {
      return null
    }
  },
  write: (key: string, value: string) => {
    try {
      localStorage.setItem(key, value)
    } catch {
      /* без памяти: выбор живёт до закрытия страницы */
    }
  },
}
