import { it, expect, describe } from 'vitest'

import { BUTTON_WORDS, REASON_WORDS, FAILURE_WORDS } from '@shared/notice-words'

import en from '../../locales/en.json'

describe('слова уведомления для модели (ADR 0256)', () => {
  it('те же, что видит человек: кнопки, причины сбоя, свои уведомления IDE', () => {
    expect(en.inbox.actions).toMatchObject(BUTTON_WORDS)
    expect(FAILURE_WORDS).toEqual(en.tasks.failures)
    expect(REASON_WORDS).toEqual(en.inbox.reasons)
  })
})
