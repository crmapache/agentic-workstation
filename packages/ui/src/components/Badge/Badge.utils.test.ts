import { Fragment, createElement } from 'react'
import { it, expect, describe } from 'vitest'

import { letterCase } from './Badge.utils'

describe('подпись из одних строчных', () => {
  it('ни заглавной, ни цифры - lower', () => {
    expect(letterCase('app.notion.com')).toBe('lower')
    expect(letterCase('/rr-plan')).toBe('lower')
    expect(letterCase('general-purpose')).toBe('lower')
    expect(letterCase('в работе')).toBe('lower')
  })

  it('заглавная или цифра где угодно - cap', () => {
    expect(letterCase('Done')).toBe('cap')
    expect(letterCase('Sun, Dec 20')).toBe('cap')
    expect(letterCase('app.notion.com +11')).toBe('cap')
    expect(letterCase('ahead 2')).toBe('cap')
    expect(letterCase('iPhone')).toBe('cap')
    expect(letterCase('Проверь воронку')).toBe('cap')
    expect(letterCase(3)).toBe('cap')
  })

  it('без букв и цифр - cap', () => {
    expect(letterCase('')).toBe('cap')
    expect(letterCase('+ ·')).toBe('cap')
    expect(letterCase(null)).toBe('cap')
  })

  it('текст собирается из частей и фрагментов, значки не в счёт', () => {
    const icon = createElement('svg', { key: 'icon' })

    expect(letterCase(['app', '.notion.com'])).toBe('lower')
    expect(letterCase(['Today', icon])).toBe('cap')
    expect(letterCase([icon, 'in use'])).toBe('lower')
    expect(letterCase(createElement(Fragment, null, 'repo', ' main'))).toBe('lower')
  })
})
