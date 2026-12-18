import type { TFunction } from 'i18next'
import { it, expect, describe } from 'vitest'

import { dueText, dueToneOf, checksText, checkToneOf, priorityToneOf } from './due.utils'

const t = ((key: string) => key) as unknown as TFunction

const TODAY = '2026-12-18'

describe('срок задачи на телефоне', () => {
  it('словом рядом с сегодня, днём недели в пределах недели, дальше - датой', () => {
    expect(dueText(t, { date: TODAY, time: null }, TODAY, '12h')).toBe('due.today')
    expect(dueText(t, { date: '2026-12-19', time: null }, TODAY, '12h')).toBe('due.tomorrow')
    expect(dueText(t, { date: '2026-12-17', time: null }, TODAY, '12h')).toBe('due.yesterday')
    expect(dueText(t, { date: '2026-12-22', time: null }, TODAY, '12h')).toBe('Tue')
    expect(dueText(t, { date: '2026-12-25', time: null }, TODAY, '12h')).toBe('Dec 25')
    expect(dueText(t, { date: '2026-12-10', time: null }, TODAY, '12h')).toBe('Dec 10')
  })

  it('час - в формате часов IDE', () => {
    expect(dueText(t, { date: TODAY, time: '14:05' }, TODAY, '12h')).toBe('due.today 2:05 PM')
    expect(dueText(t, { date: TODAY, time: '14:05' }, TODAY, '24h')).toBe('due.today 14:05')
  })

  it('тон: просрочено - красный, сегодня - акцент; у сделанной и P4 - без тона', () => {
    expect(dueToneOf({ date: '2026-12-17', time: null }, TODAY, false)).toBe('danger')
    expect(dueToneOf({ date: TODAY, time: null }, TODAY, false)).toBe('accent')
    expect(dueToneOf({ date: '2026-12-17', time: null }, TODAY, true)).toBe('neutral')
    expect(priorityToneOf(1)).toBe('danger')
    expect(priorityToneOf(4)).toBe(null)
  })

  it('открытые пункты (ADR 0237): число и ближайший срок; тон - по сроку и у сделанной', () => {
    const next = { date: '2026-12-17', time: '09:30' }

    expect(checksText(t, { open: 2, next }, TODAY, '24h')).toBe('2 · due.yesterday 09:30')
    expect(checksText(t, { open: 3, next: null }, TODAY, '12h')).toBe('3')
    expect(checkToneOf(next, TODAY)).toBe('danger')
    expect(checkToneOf({ date: TODAY, time: null }, TODAY)).toBe('accent')
    expect(checkToneOf({ date: '2026-12-20', time: null }, TODAY)).toBe('neutral')
    expect(checkToneOf(null, TODAY)).toBe('info')
  })
})
