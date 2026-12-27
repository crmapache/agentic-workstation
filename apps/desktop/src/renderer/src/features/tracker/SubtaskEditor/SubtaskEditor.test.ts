// @vitest-environment happy-dom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { it, vi, expect, describe, afterEach, beforeEach } from 'vitest'

import type { TrackerSubtask } from '@shared/tracker-subtasks'

import { SubtaskEditor } from './SubtaskEditor'

const step = (text: string): TrackerSubtask => ({
  id: 's',
  text,
  done: false,
  due: null,
  waits: '',
})
const actions = { add: vi.fn(), update: vi.fn(), move: vi.fn(), remove: vi.fn() }

let host = document.createElement('div')
let panel = createRoot(host)

const show = (subtask: TrackerSubtask) =>
  act(() =>
    panel.render(createElement(SubtaskEditor, { subtasks: [subtask], actions, today: 20_000 })),
  )
const open = (text: string) =>
  act(() =>
    [...host.querySelectorAll<HTMLButtonElement>('li button')]
      .find((one) => one.textContent === text)
      ?.click(),
  )
const field = () =>
  host.querySelector<HTMLInputElement>('input[aria-label="tracker.subtasks.text"]')
const type = (value: string) =>
  act(() => {
    const input = field()

    if (!input) throw new Error('поле не открылось')

    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
const leave = () => act(() => field()?.dispatchEvent(new FocusEvent('focusout', { bubbles: true })))

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  vi.clearAllMocks()
  host = document.createElement('div')
  document.body.append(host)
  panel = createRoot(host)
})

afterEach(() => {
  act(() => panel.unmount())
  host.remove()
})

describe('правка текста подзадачи на месте (ADR 0296)', () => {
  it('нетронутое поле не возвращает прежних слов, если подзадачу тем временем переименовали', () => {
    show(step('Old'))
    open('Old')
    expect(field()?.value).toBe('Old')
    show(step('Renamed by AI'))
    leave()

    expect(actions.update).not.toHaveBeenCalled()
    expect(field()).toBeNull()
  })

  it('набранное сохраняется, стёртое убирает подзадачу', () => {
    show(step('Old'))
    open('Old')
    type('New ')
    leave()
    expect(actions.update).toHaveBeenCalledWith('s', { text: 'New' })

    open('Old')
    type('')
    leave()
    expect(actions.remove).toHaveBeenCalledWith('s')
  })
})
