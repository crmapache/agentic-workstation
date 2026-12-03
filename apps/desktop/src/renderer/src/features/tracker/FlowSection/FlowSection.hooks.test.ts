// @vitest-environment happy-dom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { it, expect, describe, afterEach, beforeEach } from 'vitest'

import { useRowScroll } from './FlowSection.hooks'
import type { RowStart } from './FlowSection.types'

/** Наблюдатель размеров, которого дёргает сама проверка: в happy-dom раскладки нет. */
let notify: () => void = () => undefined

class ManualObserver {
  constructor(callback: () => void) {
    notify = callback
  }

  observe() {}

  disconnect() {}
}

/** Колонки ряда: шаг 300, ширина 260, ряд начинается с 100 по экрану. */
const COLUMNS = ['g1', 'g2', 'g3', 'g4']
const STEP = 300
const COLUMN_WIDTH = 260
const ROW_LEFT = 100

const Row = ({ start }: { start: RowStart }) => {
  const { row, track, handleRowScroll } = useRowScroll(start)

  return createElement(
    'div',
    { ref: row, 'data-testid': 'row', onScroll: handleRowScroll },
    createElement(
      'div',
      { ref: track },
      ...COLUMNS.map((id) => createElement('section', { key: id, 'data-group-column': id })),
    ),
  )
}

const box = (left: number, width = 0) => ({ left, right: left + width }) as DOMRect

let host: HTMLDivElement
let width = 0

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  globalThis.ResizeObserver = ManualObserver as unknown as typeof ResizeObserver
  host = document.createElement('div')
  document.body.append(host)
  width = 0
})

afterEach(() => host.remove())

const mount = (start: RowStart) => {
  const root = createRoot(host)
  const render = (next: RowStart) => act(() => root.render(createElement(Row, { start: next })))

  render(start)

  const row = host.querySelector<HTMLElement>('[data-testid="row"]')

  if (!row) throw new Error('нет ряда')

  Object.defineProperty(row, 'clientWidth', { get: () => width })
  Object.defineProperty(row, 'scrollWidth', { get: () => COLUMNS.length * STEP })
  row.getBoundingClientRect = () => box(ROW_LEFT)
  host.querySelectorAll<HTMLElement>('[data-group-column]').forEach((column, index) => {
    column.getBoundingClientRect = () => box(ROW_LEFT + index * STEP - row.scrollLeft, COLUMN_WIDTH)
  })

  /** Человек листает ряд сам: прокрутка и её событие. */
  const scrollBy = (left: number) => {
    row.scrollLeft = left
    act(() => row.dispatchEvent(new Event('scroll')))
  }

  return { row, root, render, scrollBy }
}

describe('ряд встаёт к работе, когда появляется на экране', () => {
  it('спрятанный не двигается; появился - к колонке; на экране его двигает только человек', () => {
    const { row, root, scrollBy } = mount({ kind: 'group', id: 'g2' })

    act(() => notify())
    expect(row.scrollLeft).toBe(0)

    width = 400
    act(() => notify())
    expect(row.scrollLeft).toBe(300)

    scrollBy(50)
    act(() => notify())
    expect(row.scrollLeft).toBe(50)

    // Вид спрятали и открыли снова - ряд опять у работы.
    width = 0
    act(() => notify())
    width = 400
    act(() => notify())
    expect(row.scrollLeft).toBe(300)

    act(() => root.unmount())
  })

  it('конец ряда - начало последней колонки, что влезает целиком, а не обрезанная', () => {
    const { row, root } = mount({ kind: 'end' })

    width = 500
    act(() => notify())
    // Конец прокрутки - 700: колонка с 600 видна целиком, обрезанной с 300 слева не стоит.
    expect(row.scrollLeft).toBe(600)

    act(() => root.unmount())
  })
})

describe('пока человек ряд не двигал, ряд идёт за работой', () => {
  it('в показанный пустым поток добавили работу - ряд встаёт к ней', () => {
    const { row, root, render } = mount(null)

    width = 400
    act(() => notify())
    expect(row.scrollLeft).toBe(0)

    render({ kind: 'group', id: 'g3' })
    expect(row.scrollLeft).toBe(600)

    act(() => root.unmount())
  })

  it('колонка работы и так видна целиком - ряд не дёргается', () => {
    const { row, root, render } = mount({ kind: 'group', id: 'g1' })

    width = 700
    act(() => notify())
    render({ kind: 'group', id: 'g2' })
    expect(row.scrollLeft).toBe(0)

    act(() => root.unmount())
  })

  it('человек пролистал ряд - работа его больше не двигает до нового показа', () => {
    const { row, root, render, scrollBy } = mount(null)

    width = 400
    act(() => notify())
    scrollBy(150)
    render({ kind: 'group', id: 'g3' })
    expect(row.scrollLeft).toBe(150)

    act(() => root.unmount())
  })
})
