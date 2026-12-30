import { describe, pickedOf } from './describe.ts'
import type { PickedElement } from './messages.ts'

/** Рамка держится, пока окно снимает картинку; окно промолчало - уходит сама. */
const HOLD_MS = 2000

const STYLE = `
:host { all: initial; }
.catcher { position: fixed; inset: 0; z-index: 2147483646; cursor: crosshair; }
.ring { position: fixed; z-index: 2147483647; box-sizing: border-box; border: 2px solid #f97316; border-radius: 4px; background: rgb(249 115 22 / 12%); pointer-events: none; }
.name { position: fixed; z-index: 2147483647; max-width: min(320px, calc(100vw - 8px)); overflow: hidden; box-sizing: border-box; padding: 3px 7px; border-radius: 4px; background: #f97316; color: #1a0d03; font: 600 12px/16px system-ui, sans-serif; text-overflow: ellipsis; white-space: nowrap; pointer-events: none; }
[hidden] { display: none; }
`

/** Прокрутить то, что под мышью: ловец нажатий закрывает холст, и колёсико до него не доходит. */
const scrollUnder = (node: Element | null, event: WheelEvent) => {
  for (let one = node; one; one = one.parentElement) {
    const { overflowY, overflowX } = getComputedStyle(one)
    const isTall = /auto|scroll/.test(overflowY) && one.scrollHeight > one.clientHeight
    const isWide = /auto|scroll/.test(overflowX) && one.scrollWidth > one.clientWidth
    if (!isTall && !isWide) continue
    const [top, left] = [one.scrollTop, one.scrollLeft]
    one.scrollBy(event.deltaX, event.deltaY)
    if (one.scrollTop !== top || one.scrollLeft !== left) return
  }
  scrollBy(event.deltaX, event.deltaY)
}

/**
 * Показать на элемент (ADR 0315): рамка ходит за мышью, нажатие выбирает и самому прототипу не достаётся.
 * Слой живёт в закрытом теневом дереве: стили холста до него не дотягиваются, а его - до холста.
 */
export const createPicker = (say: {
  picked: (element: PickedElement) => void
  off: () => void
}) => {
  const host = document.createElement('aw-picker')
  const root = host.attachShadow({ mode: 'closed' })
  const make = (name: string) => {
    const node = document.createElement('div')
    node.className = name

    return node
  }
  const [catcher, ring, name] = [make('catcher'), make('ring'), make('name')]
  const style = document.createElement('style')
  style.textContent = STYLE
  root.append(style, catcher, ring, name)
  let current: Element | null = null
  let holding: ReturnType<typeof setTimeout> | undefined
  /** Элемент выбран, рамка ждёт снимка: спрятанный ловец сам шлёт «мышь ушла», и рамку это не гасит. */
  let isHeld = false

  const under = (event: MouseEvent): Element | null =>
    document.elementsFromPoint(event.clientX, event.clientY).find((node) => node !== host) ?? null

  const mark = (node: Element | null) => {
    if (isHeld) return
    current = node && node !== document.documentElement ? pickedOf(node) : null
    ring.hidden = name.hidden = !current
    if (!current) return
    const { left, top, width, height } = current.getBoundingClientRect()
    ring.style.cssText = `left:${left}px;top:${top}px;width:${width}px;height:${height}px`
    name.textContent = describe(current).name
    const above = top >= 26 ? top - 24 : Math.min(top + height + 2, innerHeight - 24)
    name.style.cssText = `left:${Math.max(4, Math.min(left, innerWidth - name.offsetWidth - 4))}px;top:${Math.max(2, above)}px`
  }

  const stop = () => {
    clearTimeout(holding)
    isHeld = false
    current = null
    host.remove()
    removeEventListener('keydown', handleKey, true)
  }

  const handleKey = (event: KeyboardEvent) => {
    event.stopPropagation()
    if (event.key !== 'Escape') return
    event.preventDefault()
    stop()
    say.off()
  }

  const handlePick = () => {
    if (!current) return
    const element = describe(current)
    isHeld = true
    // Имя не попадает на снимок: оно закрыло бы соседей элемента. Рамка остаётся.
    catcher.hidden = name.hidden = true
    ring.style.background = 'none'
    holding = setTimeout(stop, HOLD_MS)
    requestAnimationFrame(() => requestAnimationFrame(() => say.picked(element)))
  }

  catcher.addEventListener('pointermove', (event) => mark(under(event)))
  catcher.addEventListener('pointerleave', () => mark(null))
  catcher.addEventListener('click', handlePick)
  catcher.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault()
      scrollUnder(under(event), event)
      mark(under(event))
    },
    { passive: false },
  )

  const start = () => {
    clearTimeout(holding)
    isHeld = false
    catcher.hidden = false
    ring.style.background = ''
    mark(null)
    document.documentElement.append(host)
    addEventListener('keydown', handleKey, true)
  }

  return { start, stop }
}
