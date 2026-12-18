import type { TFunction } from 'i18next'
import { it, expect, describe } from 'vitest'

import { repeatText } from './CardScreen.utils'

const t = ((key: string, options?: { count?: number; days?: string }) =>
  [key, options?.count, options?.days]
    .filter((part) => part !== undefined)
    .join(':')) as unknown as TFunction

describe('повтор карточки словами', () => {
  it('единица, число, дни недели по номерам с понедельника и «от выполнения»', () => {
    expect(repeatText(t, { every: 1, unit: 'day', weekdays: [], fromDone: false })).toBe(
      'tracker.repeat.every.day',
    )
    expect(repeatText(t, { every: 2, unit: 'week', weekdays: [1, 5], fromDone: false })).toBe(
      'tracker.repeat.everyN.week:2 tracker.repeat.on:Mon, Fri',
    )
    expect(repeatText(t, { every: 1, unit: 'week', weekdays: [7], fromDone: true })).toBe(
      'tracker.repeat.every.week tracker.repeat.on:Sun tracker.repeat.fromDone',
    )
  })
})
