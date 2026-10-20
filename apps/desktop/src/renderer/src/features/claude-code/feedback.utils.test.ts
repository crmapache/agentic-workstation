import { it, expect, describe } from 'vitest'

import {
  FEEDBACK_MAX_FILES,
  FEEDBACK_MAX_TEXT_CHARS,
  FEEDBACK_MAX_TOTAL_BYTES,
} from '@shared/claude-feedback'

import {
  logsFit,
  resultOf,
  shortName,
  humanBytes,
  feedbackProblem,
  pickNoteEntries,
} from './feedback.utils'

const MB = 1024 * 1024
const file = (bytes: number, id = 'a') => ({ id, name: id, bytes })

describe('отзыв в окне', () => {
  it('отправить нельзя: пусто, длинно, много файлов, тяжело', () => {
    expect(feedbackProblem('  ', [])).toBe('empty')
    expect(feedbackProblem('x'.repeat(FEEDBACK_MAX_TEXT_CHARS + 1), [])).toBe('tooLong')
    expect(
      feedbackProblem(
        'hi',
        Array.from({ length: FEEDBACK_MAX_FILES + 1 }, (_, index) => file(1, `f${index}`)),
      ),
    ).toBe('tooMany')
    expect(feedbackProblem('hi', [file(FEEDBACK_MAX_TOTAL_BYTES + 1)])).toBe('tooHeavy')
    expect(feedbackProblem('hi', [file(MB)])).toBeNull()
  })

  it('отчёт - только у бага', () => {
    expect(logsFit('bug')).toBe(true)
    expect(logsFit('idea')).toBe(false)
    expect(logsFit('hello')).toBe(false)
  })

  it('размеры словами', () => {
    expect(humanBytes(512)).toBe('512 B')
    expect(humanBytes(40 * 1024)).toBe('40 KB')
    expect(humanBytes(1.5 * MB)).toBe('1.5 MB')
    expect(humanBytes(10 * MB)).toBe('10 MB')
    expect(humanBytes(20 * MB)).toBe('20 MB')
  })

  it('длинное имя режется посередине, расширение остаётся', () => {
    const name = 'a-very-long-screen-recording-of-the-bug-2026-10-19.mov'

    expect(shortName(name)).toHaveLength(30)
    expect(shortName(name).endsWith('10-19.mov')).toBe(true)
    expect(shortName('short.txt')).toBe('short.txt')
  })

  it('записка о выборе - только случившиеся причины', () => {
    expect(pickNoteEntries({ tooBig: 1, noRoom: 0, unreadable: 2, already: 0 })).toEqual([
      ['tooBig', 1],
      ['unreadable', 2],
    ])
  })

  it('исход: ушло, ушло не всё, не ушло', () => {
    const state = { attachments: [], note: null }

    expect(resultOf({ sent: true, left: [], state })).toEqual({ kind: 'sent' })
    expect(resultOf({ sent: true, left: [{ name: 'a', reason: 'grew' }], state })).toEqual({
      kind: 'partly',
      left: [{ name: 'a', reason: 'grew' }],
    })
    expect(resultOf({ sent: false, failure: 'tooMany', status: 429, state })).toEqual({
      kind: 'failed',
      failure: 'tooMany',
      status: 429,
    })
  })
})
