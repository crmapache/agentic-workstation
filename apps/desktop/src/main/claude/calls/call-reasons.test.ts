import { it, vi, expect, describe, afterEach } from 'vitest'

import type { ConversationCall } from '@shared/panel-prefs'

import { CALL_SETTLE_MS } from '../../agents/calls/calls.constants'
import { ConversationCalls } from '../../agents/calls/conversation-calls'
import { callForResult, callForRateLimit, callForAssistantError } from './call-reasons'

const result = (fields: Record<string, unknown>) => ({ type: 'result', ...fields })
const live = { interrupted: false, stillWorking: false }
const NOW = 1_700_000_000_000

const limitEvent = (info: Record<string, unknown>) => ({
  type: 'rate_limit_event',
  rate_limit_info: { rateLimitType: 'five_hour', resetsAt: NOW / 1000 + 3600, ...info },
})

describe('повод позвать по концу хода', () => {
  it('ход кончился сам - «ход закончен»', () => {
    expect(callForResult(result({ is_error: false }), live)).toBe('turnDone')
  })

  it('остановил человек - звать не о чем', () => {
    expect(callForResult(result({ is_error: true }), { ...live, interrupted: true })).toBeNull()
  })

  it('фоновый субагент ещё работает - это не конец работы', () => {
    expect(callForResult(result({}), { ...live, stillWorking: true })).toBeNull()
  })

  it('отказ: по лимиту - «лимит», иначе - «сломалось», даже пока работают субагенты', () => {
    const limit = result({ is_error: true, result: 'Claude AI usage limit reached|1700' })
    const tooMany = result({ is_error: true, result: 'boom', api_error_status: 429 })
    const broken = result({ is_error: true, result: 'API Error: 500' })

    expect(callForResult(limit, live)).toBe('limit')
    expect(callForResult(tooMany, live)).toBe('limit')
    // Нынешние слова CLI - и без кода 429 это лимит, а не поломка.
    for (const said of [
      "You've hit your session limit · resets 8:10pm (America/Costa_Rica)",
      "You've hit your weekly limit · resets Dec 3 at 5am",
      "You've hit your 5-hour limit · resets 4pm",
      'You hit your limit',
    ]) {
      expect(callForResult(result({ is_error: true, result: said }), live)).toBe('limit')
    }
    expect(callForResult(broken, { ...live, stillWorking: true })).toBe('error')
  })

  it('ошибка ответа модели: лимит или поломка', () => {
    expect(callForAssistantError('rate_limit')).toBe('limit')
    expect(callForAssistantError('authentication_failed')).toBe('error')
    expect(callForAssistantError('')).toBeNull()
  })
})

describe('событие лимита', () => {
  it('работа идёт - звать не о чем', () => {
    expect(callForRateLimit(limitEvent({ status: 'allowed_warning' }), NOW)).toBeNull()
    expect(
      callForRateLimit(limitEvent({ status: 'rejected', rateLimitGraceActive: true }), NOW),
    ).toBeNull()
  })

  it('сброс уже прошёл - сигнал устарел', () => {
    const stale = limitEvent({ status: 'rejected', resetsAt: NOW / 1000 - 10 })

    expect(callForRateLimit(stale, NOW)).toBeNull()
  })

  it('доплата - свой повод, остановка до сброса - «лимит»; ключ - окно и его сброс', () => {
    const extra = callForRateLimit(limitEvent({ status: 'rejected', isUsingOverage: true }), NOW)
    const stop = callForRateLimit(limitEvent({ status: 'rejected' }), NOW)

    expect(extra?.reason).toBe('extraUsage')
    expect(stop?.reason).toBe('limit')
    expect(stop?.key).not.toBe(extra?.key)
  })
})

describe('поводы по вкладкам', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  const collect = () => {
    const calls: ConversationCall[] = []
    const tracker = new ConversationCalls((call) => calls.push(call))

    return { calls, tracker }
  }

  it('за такт вкладка зовёт одним, самым важным поводом', () => {
    vi.useFakeTimers()

    const { calls, tracker } = collect()

    tracker.add('a', 'turnDone')
    tracker.add('a', 'error')
    tracker.add('b', 'question')
    vi.advanceTimersByTime(CALL_SETTLE_MS)

    // Время зова - первого повода вкладки за такт, часами главного процесса (ADR 0143).
    expect(calls).toEqual([
      { conversationId: 'a', reason: 'error', at: Date.now() - CALL_SETTLE_MS },
      { conversationId: 'b', reason: 'question', at: Date.now() - CALL_SETTLE_MS },
    ])
  })

  it('повторный лимит того же окна зовёт один раз', () => {
    vi.useFakeTimers()

    const { calls, tracker } = collect()

    tracker.add('a', 'limit', 'limit:five_hour:1')
    vi.advanceTimersByTime(CALL_SETTLE_MS)
    tracker.add('a', 'limit', 'limit:five_hour:1')
    vi.advanceTimersByTime(CALL_SETTLE_MS)
    tracker.add('a', 'limit', 'limit:five_hour:2')
    vi.advanceTimersByTime(CALL_SETTLE_MS)

    expect(calls).toHaveLength(2)
  })
})
