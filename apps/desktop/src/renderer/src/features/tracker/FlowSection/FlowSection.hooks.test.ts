// @vitest-environment happy-dom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { it, expect, describe, afterEach, beforeEach } from 'vitest'

import { useRowScroll } from './FlowSection.hooks'
import type { RowStart, RowReveal } from './FlowSection.types'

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

/** Ряд и его двойник - полоса у низа экрана, как в GroupsRow. */
const Row = ({ start, reveal }: { start: RowStart; reveal: RowReveal | null }) => {
  const { row, track, bar, handleRowScroll, handleBarScroll } = useRowScroll(start, reveal)

  return createElement(
    'div',
    null,
    createElement(
      'div',
      { ref: row, 'data-testid': 'row', onScroll: handleRowScroll },
      createElement(
        'div',
        { ref: track },
        ...COLUMNS.map((id) => createElement('section', { key: id, 'data-group-column': id })),
      ),
    ),
    createElement('div', { ref: bar, 'data-testid': 'bar', onScroll: handleBarScroll }),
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
  const render = (next: RowStart, reveal: RowReveal | null = null) =>
    act(() => root.render(createElement(Row, { start: next, reveal })))

  render(start)

  const row = host.querySelector<HTMLElement>('[data-testid="row"]')
  const bar = host.querySelector<HTMLElement>('[data-testid="bar"]')

  if (!row || !bar) throw new Error('нет ряда')

  Object.defineProperty(row, 'clientWidth', { get: () => width })
  Object.defineProperty(row, 'scrollWidth', { get: () => COLUMNS.length * STEP })
  row.getBoundingClientRect = () => box(ROW_LEFT)
  host.querySelectorAll<HTMLElement>('[data-group-column]').forEach((column, index) => {
    column.getBoundingClientRect = () => box(ROW_LEFT + index * STEP - row.scrollLeft, COLUMN_WIDTH)
  })

  /** Браузер шлёт узлу событие прокрутки: он читает прокрутку уже в момент события. */
  const fire = (node: HTMLElement) => act(() => node.dispatchEvent(new Event('scroll')))

  /** Человек листает ряд сам: прокрутка и её событие. */
  const scrollBy = (left: number) => {
    row.scrollLeft = left
    fire(row)
  }

  /** Человек тянет полосу мышью: прокрутка двойника, его событие и эхо в ряду. */
  const dragBar = (left: number) => {
    bar.scrollLeft = left
    fire(bar)
    fire(row)
  }

  return { row, bar, root, render, scrollBy, dragBar, fire }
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

describe('ряд встаёт к карточке, которую просят показать (ADR 0264)', () => {
  const START: RowStart = { kind: 'group', id: 'g1' }
  const ask = (groupId: string): RowReveal => ({ groupId, request: { cardId: 'c' } })

  it('и пролистанный человеком; за работой с неё не уходит, на новую просьбу - встаёт', () => {
    const { row, root, render, scrollBy } = mount(START)
    const first = ask('g3')

    width = 400
    act(() => notify())
    scrollBy(50)
    render(START, first)
    expect(row.scrollLeft).toBe(600)

    // Та же просьба на перерисовке доски ряд не дёргает, работа - тоже.
    scrollBy(300)
    render({ kind: 'group', id: 'g4' }, first)
    expect(row.scrollLeft).toBe(300)

    render(START, ask('g3'))
    expect(row.scrollLeft).toBe(600)

    act(() => root.unmount())
  })

  it('ряда на экране ещё нет - к ней, а не к работе, когда появится', () => {
    const { row, root, render } = mount(START)

    render(START, ask('g3'))
    expect(row.scrollLeft).toBe(0)

    width = 400
    act(() => notify())
    expect(row.scrollLeft).toBe(600)

    act(() => root.unmount())
  })
})

describe('полоса у низа экрана и ряд двигают друг друга', () => {
  it('полоса доводит ряд до самого начала, хотя ряд открылся там же', () => {
    const { row, root, dragBar } = mount({ kind: 'group', id: 'g1' })

    width = 400
    act(() => notify())
    expect(row.scrollLeft).toBe(0)

    dragBar(200)
    expect(row.scrollLeft).toBe(200)

    dragBar(0)
    expect(row.scrollLeft).toBe(0)

    act(() => root.unmount())
  })

  it('полоса идёт за рядом и туда, куда раньше ряд ставила она сама', () => {
    const { row, bar, root, scrollBy, dragBar, fire } = mount({ kind: 'group', id: 'g1' })

    width = 400
    act(() => notify())
    dragBar(100)
    scrollBy(150)
    fire(bar)
    expect(bar.scrollLeft).toBe(150)

    scrollBy(100)
    expect(bar.scrollLeft).toBe(100)
    expect(row.scrollLeft).toBe(100)

    act(() => root.unmount())
  })

  it('запоздавшее эхо полосы не откатывает ряд, листаемый трекпадом', () => {
    const { row, bar, root, scrollBy, fire } = mount({ kind: 'group', id: 'g1' })

    width = 400
    act(() => notify())
    scrollBy(100)
    // Ряд уехал дальше, а событие полосы о прошлой записи пришло раньше события ряда.
    row.scrollLeft = 110
    fire(bar)
    expect(row.scrollLeft).toBe(110)

    fire(row)
    fire(bar)
    fire(bar)
    expect(row.scrollLeft).toBe(110)
    expect(bar.scrollLeft).toBe(110)

    act(() => root.unmount())
  })
})
