import { it, expect, describe } from 'vitest'

import { nextRate, playTime, playerKey, rateLabel } from './PlayerBar.utils'

describe('время записи', () => {
  it('минуты без нуля впереди, часы - только когда есть', () => {
    expect([0, 7_900, 760_000, 3_725_000].map(playTime)).toEqual([
      '0:00',
      '0:07',
      '12:40',
      '1:02:05',
    ])
  })
})

describe('скорость записи', () => {
  it('подпись - числом с крестом, следующая - по кругу', () => {
    expect([1, 2.5].map(rateLabel)).toEqual(['1×', '2.5×'])
    expect(nextRate([1, 1.5, 5], 1)).toBe(1.5)
    expect(nextRate([1, 1.5, 5], 5)).toBe(1)
  })
})

/** Нажатие на элементе: где он стоит, говорят селекторы, которым он отвечает. */
const press = (key: string, inside: readonly string[] = [], held = {}) => {
  const target = {
    closest: (selector: string): unknown => (inside.includes(selector) ? target : null),
  }

  return playerKey({
    key,
    target: target as unknown as EventTarget,
    defaultPrevented: false,
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    ...held,
  })
}

describe('клавиши проигрывателя', () => {
  it('стрелки - шаг, пробел - играть', () => {
    expect(['ArrowLeft', 'ArrowRight', ' ', 'ArrowUp', 'a'].map((key) => press(key))).toEqual([
      'back',
      'forward',
      'toggle',
      null,
      null,
    ])
  })

  it('с ⌘ и другими - не наше, нажатое уже кем-то взято - тоже', () => {
    expect(press('ArrowLeft', [], { metaKey: true })).toBeNull()
    expect(press('ArrowLeft', [], { defaultPrevented: true })).toBeNull()
  })

  it('в списке скоростей стрелки и пробел - его', () => {
    expect(press('ArrowRight', ['[popover]'])).toBeNull()
    expect(press(' ', ['[popover]', 'button'])).toBeNull()
  })

  it('пробел на кнопке полосы - играть, на крестике - нажать крестик', () => {
    expect(press(' ', ['button', '[data-player-bar]'])).toBe('toggle')
    expect(press(' ', ['button'])).toBeNull()
  })
})
