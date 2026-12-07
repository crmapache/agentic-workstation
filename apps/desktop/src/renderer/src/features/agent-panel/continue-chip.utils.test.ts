import { it, expect, describe } from 'vitest'

import type { FeedItem, UserFeedItem } from '@shared/conversation-feed'
import type { DraftToken } from '@shared/message-draft'

import {
  continueChip,
  spelledTokens,
  withContinueChip,
  holdsContinueChip,
  withoutContinueChip,
} from './continue-chip.utils'
import { continueWord, speakerLanguage } from './continue-word.utils'
import { clipboardHtml, clipboardTextOf, clipboardTokens } from './draft-clipboard.utils'
import { tokensText, composePrompt } from './draft.utils'

const said = (text: string, patch: Partial<UserFeedItem> = {}): UserFeedItem => ({
  id: `u-${text}`,
  kind: 'user',
  parentToolUseId: null,
  text,
  time: 0,
  images: [],
  steering: false,
  ...patch,
})

const answer = (text: string): FeedItem => ({
  id: `a-${text}`,
  kind: 'assistant',
  parentToolUseId: null,
  text,
  streaming: false,
})

const chip: DraftToken = { kind: 'chip', chip: continueChip('Продолжай') }

describe('слово чипа «продолжить» (ADR 0165)', () => {
  it('на языке, которым человек пишет в разговоре, а не языке ответов', () => {
    const items = [
      said('Сделай чип в поле ввода, который предлагает продолжить работу'),
      answer('Done. The chip is in the composer and the tests pass.'),
    ]

    expect(continueWord(items)).toBe('Продолжай')
    expect(continueWord([said('Fix the failing test in the parser and run it again')])).toBe(
      'Continue',
    )
    expect(continueWord([said('Arregla el error de la página y avísame cuando esté')])).toBe(
      'Continúa',
    )
  })

  it('короткое «ok» языка не говорит - решают сообщения раньше', () => {
    const items = [said('Посмотри, почему падает сборка на этой ветке'), said('ok')]

    expect(speakerLanguage(items)).toBe('ru')
  })

  it('пути и карточки из чипов язык не меняют, сообщения панели не в счёт', () => {
    const items = [
      said('Почини это место пожалуйста', {
        draft: {
          tokens: [
            { kind: 'text', value: 'Почини это место пожалуйста ' },
            {
              kind: 'chip',
              chip: { kind: 'paste', value: 'pasted', text: 'The build is red and the tests fail' },
            },
          ],
          quotes: [],
        },
      }),
      said('The usage limit that stopped you has reset. Carry on from where you stopped.', {
        auto: 'limit',
      }),
    ]

    expect(speakerLanguage(items)).toBe('ru')
  })

  it('сказанное голосом несёт язык сразу', () => {
    expect(speakerLanguage([said('ok', { voice: { lang: 'pt' } })])).toBe('pt')
  })

  it('язык не узнался - слово по-английски', () => {
    expect(continueWord([])).toBe('Continue')
    expect(continueWord([said('@src/a.ts')])).toBe('Continue')
  })
})

describe('чип «продолжить» в поле', () => {
  it('встаёт в начало поля с пробелом, набранное остаётся за ним', () => {
    expect(withContinueChip([], 'Продолжай')).toEqual([chip, { kind: 'text', value: ' ' }])
    expect(withContinueChip([{ kind: 'text', value: 'и проверь тесты' }], 'Продолжай')).toEqual([
      chip,
      { kind: 'text', value: ' ' },
      { kind: 'text', value: 'и проверь тесты' },
    ])
    expect(withContinueChip([{ kind: 'text', value: '\nниже' }], 'Продолжай')).toEqual([
      chip,
      { kind: 'text', value: '\nниже' },
    ])
  })

  it('уходит со своим пробелом и ничего набранного не трогает', () => {
    const tokens = withContinueChip([{ kind: 'text', value: ' и проверь тесты' }], 'Продолжай')

    expect(holdsContinueChip(tokens)).toBe(true)
    expect(withoutContinueChip(tokens)).toEqual([{ kind: 'text', value: 'и проверь тесты' }])
    expect(withoutContinueChip(withContinueChip([], 'Продолжай'))).toEqual([])
    expect(holdsContinueChip(withoutContinueChip(tokens))).toBe(false)
  })

  it('из поля уходит словом: модели, в историю и в буфер', () => {
    const tokens: DraftToken[] = [chip, { kind: 'text', value: ' и проверь тесты' }]

    expect(spelledTokens(tokens)).toEqual([
      { kind: 'text', value: 'Продолжай' },
      { kind: 'text', value: ' и проверь тесты' },
    ])
    expect(tokensText(tokens)).toBe('Продолжай и проверь тесты')
    expect(composePrompt({ tokens, quotes: [] }, 0)).toBe('Продолжай и проверь тесты')
    expect(clipboardTextOf(tokens)).toBe('Продолжай и проверь тесты')
    // В другом поле это просто слово, а не чип, который там некому снять.
    expect(clipboardTokens(clipboardHtml(tokens))).toEqual(spelledTokens(tokens))
  })
})
