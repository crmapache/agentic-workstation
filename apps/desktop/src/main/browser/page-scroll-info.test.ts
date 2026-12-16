import { it, expect, describe } from 'vitest'

import { scrollText, scrollPlace } from './page-scroll-info'

describe('строка про прокрутку (ADR 0216)', () => {
  it('говорит, сколько экранов выше и ниже, вверху и внизу', () => {
    expect(scrollPlace({ above: 0, below: 2500, view: 800 })).toBe(
      'at the top, 3.1 screens more below',
    )
    expect(scrollPlace({ above: 800, below: 0, view: 800 })).toBe('1 screen above, at the bottom')
  })

  it('страница и крупные области внутри неё - одной строкой', () => {
    expect(
      scrollText({
        page: null,
        areas: [
          {
            name: 'Messages',
            x: 700,
            y: 400,
            width: 600,
            height: 700,
            above: 7000,
            below: 0,
            view: 700,
          },
        ],
      }),
    ).toBe(
      'Scroll: the scrolling area "Messages" (600x700 around 700,400) is 10 screens above, at the bottom.',
    )
  })

  it('листать нечего - так и сказать, чтобы не крутить впустую', () => {
    expect(scrollText({ page: null, areas: [] })).toBe('Scroll: the page fits the window.')
  })
})
