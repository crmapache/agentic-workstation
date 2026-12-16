import { loaded, textOf } from './ax-element'
import type { Ref, AxNative } from './ax-element'
import type { Point } from './computer.types'

/**
 * Сколько списка за краем окна под точкой экрана мака (ADR 0216) - через доступность macOS. У
 * обычных приложений (Finder, Настройки, Почта, Заметки) область прокрутки (AXScrollArea) отдаёт
 * своё содержимое целиком, с местом и размером: по ним видно, сколько выше и ниже видимого.
 * Страницы Chrome и окна приложений на Electron так не умеют - их содержимое в доступности
 * размером с окно, и там строки нет (страницы видит коннектор Browser).
 */

/** Прокрутка в точках экрана: сколько выше и ниже видимого, высота видимого. */
export type AxScroll = { above: number; below: number; view: number }

/** Выше по цепочке не идём: область прокрутки - в паре десятков шагов от элемента под точкой. */
const MAX_DEPTH = 25

/** Меньше этого за краем - прокручивать нечего. */
const EDGE_PT = 4

const AX_SUCCESS = 0
const AX_POSITION = 1
const AX_SIZE = 2

type Box = { y: number; height: number }

/** Атрибут-объект элемента (освобождает тот, кто взял). */
const copy = (lib: AxNative, element: Ref, name: string): Ref => {
  const value: Ref[] = [null]

  return lib.attribute(element, lib.key(name), value) === AX_SUCCESS ? value[0] : null
}

/** Вертикаль элемента: верх и высота в точках экрана. */
const boxOf = (lib: AxNative, element: Ref): Box | null => {
  const position = copy(lib, element, 'AXPosition')
  const size = copy(lib, element, 'AXSize')

  try {
    const at = new Float64Array(2)
    const extent = new Float64Array(2)

    if (!position || !size) return null
    if (!lib.axValue(position, AX_POSITION, at) || !lib.axValue(size, AX_SIZE, extent)) return null

    return { y: at[1] ?? 0, height: extent[1] ?? 0 }
  } finally {
    if (position) lib.release(position)
    if (size) lib.release(size)
  }
}

/** Прокрутка области: её видимая часть против первого содержимого (AXContents). */
const scrollOf = (lib: AxNative, area: Ref): AxScroll | null => {
  const view = boxOf(lib, area)
  const contents = copy(lib, area, 'AXContents')

  try {
    const content = contents && lib.count(contents) > 0 ? lib.item(contents, 0) : null
    const box = content ? boxOf(lib, content) : null

    if (!view || !box || box.height <= view.height + EDGE_PT) return null

    return {
      above: Math.max(0, Math.round(view.y - box.y)),
      below: Math.max(0, Math.round(box.y + box.height - (view.y + view.height))),
      view: Math.round(view.height),
    }
  } finally {
    if (contents) lib.release(contents)
  }
}

/**
 * Прокрутка ближайшей к точке области (точки экрана, как у CGEvent): от элемента под точкой вверх
 * до окна. Страница браузера или окно на Electron (AXWebArea), приложение не ответило - null.
 */
export const macScrollAt = (at: Point): AxScroll | null => {
  const lib = loaded()
  const found: Ref[] = [null]

  if (lib.elementAt(lib.systemWide, at.x, at.y, found) !== AX_SUCCESS || !found[0]) return null

  const owned: Ref[] = [found[0]]

  try {
    for (let element: Ref = found[0], depth = 0; depth < MAX_DEPTH; depth += 1) {
      const role = textOf(lib, element, 'AXRole')

      if (role === 'AXWebArea' || role === 'AXWindow' || role === 'AXApplication') return null

      if (role === 'AXScrollArea') {
        const scroll = scrollOf(lib, element)

        if (scroll) return scroll
      }

      const parent = copy(lib, element, 'AXParent')

      if (!parent) return null

      owned.push(parent)
      element = parent
    }

    return null
  } finally {
    for (const ref of owned) lib.release(ref)
  }
}
