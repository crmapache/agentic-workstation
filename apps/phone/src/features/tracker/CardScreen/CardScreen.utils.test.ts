import type { TFunction } from 'i18next'
import { it, expect, describe } from 'vitest'

import type { ProviderCaps } from '@agentic-workstation/remote-protocol/wire-types'

import { midnightOf } from '../../../lib/days.utils'
import { repeatText, commentTime, commentAuthor } from './CardScreen.utils'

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

describe('комментарий карточки', () => {
  it('автор: человек, провайдер именем из списка машины, незнакомый - AI', () => {
    const providers = [{ id: 'codex', label: 'Codex' }] as ProviderCaps[]

    expect(commentAuthor(t, 'person', null, providers)).toBe('tracker.comments.you')
    expect(commentAuthor(t, 'codex', undefined, providers)).toBe('Codex')
    expect(commentAuthor(t, 'ai', null, providers)).toBe('tracker.comments.ai')
  })

  it('откуда агент (ADR 0237) - через точку после имени, у человека - нет', () => {
    const providers = [{ id: 'claude', label: 'Claude Code' }] as ProviderCaps[]

    expect(commentAuthor(t, 'claude', 'Daily summary', providers)).toBe(
      'Claude Code · Daily summary',
    )
    expect(commentAuthor(t, 'ai', 'Fix CI', providers)).toBe('tracker.comments.ai · Fix CI')
    expect(commentAuthor(t, 'person', 'Fix CI', providers)).toBe('tracker.comments.you')
  })

  it('время: сегодня и вчера словом, неделя - днём, дальше - датой; час - формата IDE', () => {
    const at = (day: string, hours: number) => midnightOf(day) + hours * 60 * 60 * 1000

    expect(commentTime(t, at('2026-12-18', 14), '2026-12-18', '24h')).toBe('due.today 14:00')
    expect(commentTime(t, at('2026-12-17', 9), '2026-12-18', '12h')).toBe('due.yesterday 9:00 AM')
    expect(commentTime(t, at('2026-12-14', 9), '2026-12-18', '24h')).toBe('Mon 09:00')
    expect(commentTime(t, at('2026-12-01', 9), '2026-12-18', '12h')).toBe('Dec 1, 9:00 AM')
    expect(commentTime(t, at('2026-12-19', 0.5), '2026-12-18', '24h')).toBe('due.today 00:30')
  })
})
