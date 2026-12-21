// @vitest-environment happy-dom
import { it, vi, expect, describe, beforeAll } from 'vitest'

import { installSideButtonGuard } from './side-buttons'

const press = (target: EventTarget, type: string, button: number): MouseEvent => {
  const event = new MouseEvent(type, { button, bubbles: true, cancelable: true })

  target.dispatchEvent(event)

  return event
}

describe('боковые кнопки мыши', () => {
  beforeAll(() => installSideButtonGuard())

  it('«назад» и «вперёд» не доходят до страницы и не переносят фокус', () => {
    const area = document.body.appendChild(document.createElement('div'))
    const seen = vi.fn()

    area.addEventListener('mousedown', seen)
    document.addEventListener('pointerdown', seen, true)

    for (const button of [3, 4]) {
      expect(press(area, 'mousedown', button).defaultPrevented).toBe(true)
      expect(press(area, 'mouseup', button).defaultPrevented).toBe(true)
      press(area, 'pointerdown', button)
    }

    expect(seen).not.toHaveBeenCalled()
  })

  it('основную, правую и среднюю кнопки не трогает', () => {
    const area = document.body.appendChild(document.createElement('div'))
    const seen = vi.fn()

    area.addEventListener('mousedown', seen)

    for (const button of [0, 1, 2])
      expect(press(area, 'mousedown', button).defaultPrevented).toBe(false)

    expect(seen).toHaveBeenCalledTimes(3)
  })

  it('слушатели самого окна в фазе перехвата нажатие видят', () => {
    const seen = vi.fn()

    window.addEventListener('pointerdown', seen, true)
    press(document.body, 'pointerdown', 3)

    expect(seen).toHaveBeenCalledOnce()
  })
})
