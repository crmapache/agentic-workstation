import { isCalm } from '../runtime/dom.ts'

/**
 * Контур вокруг блока. Повторяет его скругление с одинаковым просветом, ничего не закрашивает и
 * переезжает от блока к блоку, а не мигает. Два таких: выбранное место и то, на что навели.
 */
export interface Shape {
  left: number
  top: number
  width: number
  height: number
  radius: number
}

export const shapeOf = (block: HTMLElement, page: HTMLElement): Shape => {
  const box = block.getBoundingClientRect()
  // Всё меряется от документа, а не от экрана: страница уезжает под панель вместе со своими метками.
  const base = page.getBoundingClientRect()
  const style = getComputedStyle(block)
  const own = Number.parseFloat(style.borderTopLeftRadius) || 0
  // Строка белого листа: своего фона нет, поэтому контур строится вокруг её содержимого.
  const wrap = block.closest('.table-wrap')?.getBoundingClientRect()
  let top = box.top - 5
  let bottom = box.bottom + 5
  let side = 5
  let radius = own + 5
  if (!own) {
    const air = block.matches('tr')
      ? -4
      : block.matches('.plain > li')
        ? 4
        : block.matches('p')
          ? 8
          : 9
    top = box.top + Number.parseFloat(style.paddingTop) - air
    bottom = box.bottom - Number.parseFloat(style.paddingBottom) + air
    side = 12
    radius = 16
  }
  const left = Math.max(base.left + 2, 2, box.left - side)
  const end = Math.min(box.right + side, wrap ? wrap.right - 8 : Infinity, base.right - 2)

  return {
    left: left - base.left,
    top: top - base.top,
    width: end - left,
    height: bottom - top,
    radius,
  }
}

export interface Ring {
  at: () => string
  isOn: () => boolean
  /** Переехать плавно к другому блоку; без isGlide - встать сразу, вслед за сдвинувшимся своим. */
  show(block: HTMLElement, isGlide?: boolean): void
  hide(): void
}

export const ringOf = (className: string, layer: HTMLElement, page: HTMLElement): Ring => {
  const node = document.createElement('div')
  node.className = `cm-ring ${className}`
  layer.append(node)
  let on = false
  let last = ''
  let until = 0

  return {
    at: () => (on ? last : ''),
    isOn: () => on,
    show(block, isGlide = true) {
      const { left, top, width, height, radius } = shapeOf(block, page)
      const next = [left, top, width, height, radius].map((n) => n.toFixed(1)).join()
      if (isGlide && on && !isCalm()) until = performance.now() + 420
      node.classList.toggle('is-gliding', performance.now() < until)
      if (on && next === last) return
      last = next
      Object.assign(node.style, {
        left: `${left}px`,
        top: `${top}px`,
        width: `${width}px`,
        height: `${height}px`,
        borderRadius: `${radius}px`,
      })
      if (on) return
      void node.offsetWidth
      on = true
      node.classList.add('is-on')
    },
    hide() {
      on = false
      until = 0
      node.classList.remove('is-on', 'is-gliding')
    },
  }
}
