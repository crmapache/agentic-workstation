import { it, expect, describe } from 'vitest'

import { timeLeft, qrDataUrl } from './RemoteScreen.utils'

describe('экран удалённого доступа', () => {
  it('отсчёт кода: минуты вверх, последняя минута - секундами, истёкший - ноль', () => {
    expect(timeLeft(180_000, 0)).toEqual({ unit: 'min', count: 3 })
    expect(timeLeft(61_000, 0)).toEqual({ unit: 'min', count: 2 })
    expect(timeLeft(42_000, 0)).toEqual({ unit: 's', count: 42 })
    expect(timeLeft(0, 5000)).toEqual({ unit: 's', count: 0 })
  })

  it('QR - картинкой SVG, адрес с секретом не попадает в неё текстом', () => {
    const url = 'https://relay.mzpizote.com/p#1.agent.secret.ABCD'
    const image = qrDataUrl(url)

    expect(image.startsWith('data:image/svg+xml;charset=utf-8,')).toBe(true)
    expect(decodeURIComponent(image)).toContain('<svg')
    expect(decodeURIComponent(image)).not.toContain('secret')
  })
})
