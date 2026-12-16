import { it, expect, describe } from 'vitest'

import type { HeldTab } from './browser-sessions'
import { keyGapMs, humanPath, BRISK_PACE, CAREFUL_PACE, moveDurationOf } from './human-motion'
import type { Page } from './page'
import { sitePace, isCarefulHost } from './site-pace'

/** Вкладка с адресом и страница, которая на скрипт отвечает answer (или бросает). */
const pageAt = (url: string, answer: unknown = { origin: new URL(url).origin, guard: '' }) => {
  const tab = { url } as HeldTab
  let probes = 0
  const page = {
    tab,
    cdp: () => {
      probes += 1

      return answer instanceof Error
        ? Promise.reject(answer)
        : Promise.resolve({ result: { value: answer } })
    },
  } as unknown as Page

  return { page, tab, probes: () => probes }
}

describe('темп руки по сайту (ADR 0216)', () => {
  it('соцсети, рынки, деньги и вход в аккаунты - осторожно, с поддоменами', () => {
    expect(isCarefulHost('www.linkedin.com')).toBe(true)
    expect(isCarefulHost('m.facebook.com')).toBe(true)
    expect(isCarefulHost('accounts.google.com')).toBe(true)
    expect(isCarefulHost('linkedin.com.evil.io')).toBe(false)
    expect(isCarefulHost('example.com')).toBe(false)
  })

  it('сайт из списка - осторожно, не спрашивая страницу', async () => {
    const { page, probes } = pageAt('https://www.facebook.com/messages')

    expect(await sitePace(page, 0)).toBe(CAREFUL_PACE)
    expect(probes()).toBe(0)
  })

  it('обычный сайт - быстро; решение помнится, пока он тот же', async () => {
    const { page, probes } = pageAt('https://docs.example.com/guide')

    expect(await sitePace(page, 0)).toBe(BRISK_PACE)
    expect(await sitePace(page, 5000)).toBe(BRISK_PACE)
    expect(probes()).toBe(1)
    // Защита могла догрузиться: быстрый темп перепроверяется.
    expect(await sitePace(page, 30_000)).toBe(BRISK_PACE)
    expect(probes()).toBe(2)
  })

  it('на странице стоит защита от ботов - осторожно', async () => {
    const { page, tab } = pageAt('https://shop.example.com/', {
      origin: 'https://shop.example.com',
      guard: 'challenges.cloudflare.com',
    })

    expect(await sitePace(page, 0)).toBe(CAREFUL_PACE)
    expect(tab.care?.why).toBe('challenges.cloudflare.com')
  })

  it('новый сайт во вкладке решается заново; страница без скриптов - быстро, по адресу', async () => {
    const { page, tab } = pageAt('https://www.linkedin.com/feed')

    expect(await sitePace(page, 0)).toBe(CAREFUL_PACE)

    tab.url = 'http://localhost:3026/'

    expect(await sitePace(page, 1)).toBe(BRISK_PACE)

    const blank = pageAt('https://example.org/', new Error('no scripts'))

    expect(await sitePace(blank.page, 0)).toBe(BRISK_PACE)
  })
})

describe('быстрая рука', () => {
  it('тот же путь в 2,5 раза короче: стрелку видно, но ждать её незачем', () => {
    const random = () => 0.5
    const careful = moveDurationOf(500, random)
    const brisk = moveDurationOf(500, random, BRISK_PACE)

    expect(brisk).toBe(Math.round(careful * BRISK_PACE.move))
    expect(humanPath({ x: 0, y: 0 }, { x: 500, y: 0 }, random, BRISK_PACE).at(-1)).toMatchObject({
      x: 500,
      y: 0,
    })
  })

  it('быстрая рука при наборе не задумывается', () => {
    // random() < 0.04 у осторожной руки - задумчивая пауза.
    const random = () => 0.01

    expect(keyGapMs('a', random, CAREFUL_PACE)).toBeGreaterThan(150)
    expect(keyGapMs('a', random, BRISK_PACE)).toBeLessThan(40)
  })
})
