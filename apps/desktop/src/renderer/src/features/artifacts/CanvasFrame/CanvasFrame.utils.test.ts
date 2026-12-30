import { it, expect, describe } from 'vitest'

import { shotArea, isOwnFocus, canvasMessage } from './CanvasFrame.utils'

const element = {
  name: 'Button “Save”',
  selector: '#save',
  text: 'Save',
  inside: ['B'],
  box: { x: 1, y: 2, width: 3, height: 4 },
}

describe('сообщения холста', () => {
  it('принимаются только целые, лишнее не доходит', () => {
    expect(canvasMessage({ aw: 'picked', element: { ...element, extra: 1 } })).toEqual({
      aw: 'picked',
      element,
    })
    expect(canvasMessage({ aw: 'picked', element: { ...element, box: { x: NaN } } })).toBeNull()
    expect(
      canvasMessage({ aw: 'picked', element: { ...element, text: 'x'.repeat(999) } }),
    ).toBeNull()
    expect(canvasMessage({ aw: 'comment', act: {} })).toBeNull()
    expect(canvasMessage('ready')).toBeNull()
    expect(canvasMessage({ aw: 'ready' })).toBeNull()
    expect(canvasMessage({ aw: 'ready', page: 'two.html' })).not.toBeNull()
  })

  it('ссылка - только на сайт и в почту', () => {
    expect(canvasMessage({ aw: 'link', href: 'https://example.com/' })).not.toBeNull()
    expect(canvasMessage({ aw: 'link', href: 'file:///etc/passwd' })).toBeNull()
    expect(canvasMessage({ aw: 'link', href: 'javascript:alert(1)' })).toBeNull()
  })
})

describe('снимок вокруг элемента', () => {
  const frame = { x: 100, y: 50, width: 1000, height: 600 }

  it('маленькую кнопку берёт с окружением и у края не вылезает', () => {
    expect(shotArea(frame, 1000, { x: 500, y: 300, width: 40, height: 20 })).toEqual({
      x: 440,
      y: 250,
      width: 360,
      height: 220,
    })
    expect(shotArea(frame, 1000, { x: 0, y: 580, width: 40, height: 20 })).toEqual({
      x: 100,
      y: 430,
      width: 360,
      height: 220,
    })
  })

  it('уменьшенный холст: точки холста переводятся в точки окна', () => {
    const area = shotArea(frame, 2000, { x: 1000, y: 600, width: 800, height: 400 })

    expect(area).toEqual({ x: 568, y: 318, width: 464, height: 264 })
  })

  it('элемент больше фрейма - весь фрейм', () => {
    expect(shotArea(frame, 1000, { x: -10, y: -900, width: 1020, height: 3000 })).toEqual(frame)
  })
})

it('фокус в холст: посреди набора в чате его не отдают, а мыши, Tab и паузе - да', () => {
  const typing = { hasMoved: false, sinceKey: 200, lastKey: 'a' }

  expect(isOwnFocus(typing)).toBe(false)
  expect(isOwnFocus({ ...typing, hasMoved: true })).toBe(true)
  expect(isOwnFocus({ ...typing, lastKey: 'Tab' })).toBe(true)
  expect(isOwnFocus({ ...typing, sinceKey: 5000 })).toBe(true)
})
