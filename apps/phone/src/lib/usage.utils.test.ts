import type { TFunction } from 'i18next'
import { it, expect, describe } from 'vitest'

import type { ConversationWire } from '@agentic-workstation/remote-protocol/wire-types'

import {
  windowNow,
  usageShare,
  windowTone,
  percentText,
  windowLabel,
  conversationMeters,
} from './usage.utils'

const HOUR = 60 * 60 * 1000
const WEEK = 7 * 24 * HOUR

const t = ((key: string, values: Record<string, unknown> = {}) =>
  `${key}${JSON.stringify(values)}`) as unknown as TFunction

const conversation = (patch: Partial<ConversationWire>): ConversationWire =>
  ({ context: { tokens: 0, window: 0 }, usage: null, ...patch }) as ConversationWire

describe('лимиты на телефоне', () => {
  it('окно лимита: неделя одной модели - с её именем', () => {
    expect(windowLabel(t, { group: 'session', model: '', percent: 1, resetsAt: null })).toBe(
      'accounts.windows.session{"defaultValue":"session"}',
    )
    expect(windowLabel(t, { group: 'weekly', model: 'Opus', percent: 1, resetsAt: null })).toBe(
      'accounts.windows.weeklyModel{"model":"Opus"}',
    )
  })

  it('проценты целыми, полоса до края', () => {
    expect(percentText(42.6)).toBe('43%')
    expect(percentText(-1)).toBe('0%')
    expect(usageShare(130)).toBe(1)
    expect(usageShare(25)).toBe(0.25)
  })

  it('окно по часам телефона: срок без разницы часов, прошедший сброс - пустое окно без срока', () => {
    const window = { group: 'weekly', model: '', percent: 60, resetsAt: 10_000 }

    expect(windowNow(window, 5_000, 1_000)).toEqual({ percent: 60, resetsAt: 9_000 })
    expect(windowNow(window, 9_500, 1_000)).toEqual({ percent: 0, resetsAt: null })
    expect(windowNow({ ...window, resetsAt: null }, 0, 0)).toEqual({ percent: 60, resetsAt: null })
  })

  it('неделя красится по темпу, как кольцо в окне IDE: 48% на второй день - не зелёная', () => {
    const now = Date.parse('2026-12-04T12:19:00Z')
    const week = (percent: number, resetsAt: number) => ({
      group: 'weekly',
      model: '',
      percent,
      resetsAt,
      span: WEEK,
    })
    const tones = (percent: number, resetsAt: number) =>
      conversationMeters(
        t,
        conversation({ usage: { windows: [week(percent, resetsAt)], extra: null, fetchedAt: 0 } }),
        now,
        0,
      ).map((meter) => meter.tone)

    expect(tones(48, now + 5 * 24 * HOUR + 22 * HOUR)).toEqual(['high'])
    expect(tones(52, now + 5 * 24 * HOUR + 22 * HOUR)).toEqual(['danger'])
    // Та же половина в последний день недели - в запасе.
    expect(tones(48, now + 6 * HOUR)).toEqual(['success'])
  })

  it('полоса экрана аккаунтов - того же тона, что показание под полем, по часам телефона', () => {
    // 58% пяти часов за первые полчаса - тревога, хоть процент и не велик. Часы IDE на минуту впереди.
    const now = Date.parse('2026-12-18T10:00:00Z')
    const offset = 60_000
    const session = {
      group: 'session',
      model: '',
      percent: 58,
      resetsAt: now + offset + 4.5 * HOUR,
      span: 5 * HOUR,
    }
    const meters = conversationMeters(
      t,
      conversation({ usage: { windows: [session], extra: null, fetchedAt: 0 } }),
      now,
      offset,
    )

    expect(windowTone(session, now, offset)).toBe('danger')
    expect(meters.map((meter) => meter.tone)).toEqual(['danger'])
  })

  it('под полем разговора: контекст, затем окна его аккаунта по часам телефона', () => {
    const meters = conversationMeters(
      t,
      conversation({
        context: { tokens: 50_000, window: 200_000 },
        usage: {
          windows: [
            { group: 'session', model: '', percent: 40, resetsAt: 10_000, span: 5 * HOUR },
            { group: 'weekly', model: '', percent: 90, resetsAt: 2_000, span: WEEK },
          ],
          extra: null,
          fetchedAt: 0,
        },
      }),
      5_000,
      1_000,
    )

    expect(
      meters.map(({ key, percent, tone, resetsAt }) => [key, percent, tone, resetsAt]),
    ).toEqual([
      ['context', 25, 'success', null],
      ['session|', 40, 'success', 9_000],
      // Сброс уже прошёл по часам телефона: окно новое и пустое, срока у него нет.
      ['weekly|', 0, 'success', null],
    ])
  })

  it('исчерпанное окно с доплатой горит; без окна контекста и лимитов - пусто', () => {
    const [burning] = conversationMeters(
      t,
      conversation({
        usage: {
          windows: [{ group: 'session', model: '', percent: 100, resetsAt: null }],
          extra: 12,
          fetchedAt: 0,
        },
      }),
      0,
      0,
    )

    expect(burning).toMatchObject({ burning: true, tone: 'accent' })
    expect(conversationMeters(t, conversation({}), 0, 0)).toEqual([])
  })
})
