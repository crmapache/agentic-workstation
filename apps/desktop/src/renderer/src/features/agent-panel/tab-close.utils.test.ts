import { it, expect, describe } from 'vitest'

import type { Conversation } from '@shared/conversation'

import type { ComposerDraft } from './draft.types'
import { closeQuestion, isClosableTab } from './tab-close.utils'

const blank = (change: Partial<Conversation> = {}): Conversation =>
  ({
    id: 'c',
    title: '',
    titleSource: 'default',
    outcome: 'none',
    status: 'idle',
    queue: [],
    fork: null,
    ...change,
  }) as Conversation

describe('можно ли закрыть вкладку разговора', () => {
  it('последнюю пустую - нет, среди других - да', () => {
    expect(isClosableTab(blank(), 1)).toBe(false)
    expect(isClosableTab(blank(), 2)).toBe(true)
  })

  it('последнюю, в которой что-то есть, - да', () => {
    expect(isClosableTab(blank({ outcome: 'done', title: 'Fix the bug' }), 1)).toBe(true)
    expect(isClosableTab(blank({ status: 'running' }), 1)).toBe(true)
    expect(isClosableTab(blank({ titleSource: 'user', title: 'Plan' }), 1)).toBe(true)
    expect(isClosableTab(blank({ fork: { sourceTitle: 'A' } as Conversation['fork'] }), 1)).toBe(
      true,
    )
  })
})

const typed = (value: string): ComposerDraft => ({ tokens: [{ kind: 'text', value }], quotes: [] })

describe('о чём спросить перед закрытием вкладки', () => {
  it('пустое поле у свободной вкладки - закрыть сразу, и крестиком, и клавишей', () => {
    expect(closeQuestion(blank(), undefined, false)).toBeNull()
    expect(closeQuestion(blank(), undefined, true)).toBeNull()
  })

  it('набранный текст спрашивает при любом закрытии', () => {
    expect(closeQuestion(blank(), typed('как бы мне'), false)).toBe('unsent')
    expect(closeQuestion(blank(), typed('как бы мне'), true)).toBe('unsent')
  })

  it('пробелы - не текст, а картинка или цитата без слов - текст', () => {
    expect(closeQuestion(blank(), typed('  \n '), false)).toBeNull()

    const picture: ComposerDraft = {
      tokens: [{ kind: 'chip', chip: { kind: 'img', value: 'Image #1' } }],
      quotes: [],
    }
    const quote: ComposerDraft = { tokens: [], quotes: [{ id: 'q', text: 'строка ответа' }] }

    expect(closeQuestion(blank(), picture, false)).toBe('unsent')
    expect(closeQuestion(blank(), quote, false)).toBe('unsent')
  })

  it('работающий агент без текста спрашивает только у клавиши', () => {
    const running = blank({ status: 'running' })
    const waiting = blank({ backgroundWork: true })

    expect(closeQuestion(running, undefined, true)).toBe('working')
    expect(closeQuestion(waiting, undefined, true)).toBe('working')
    expect(closeQuestion(running, undefined, false)).toBeNull()
  })

  it('текст у работающей вкладки - вопрос про то и другое, и у крестика тоже', () => {
    const running = blank({ status: 'running' })

    expect(closeQuestion(running, typed('ещё'), false)).toBe('unsentWorking')
    expect(closeQuestion(running, typed('ещё'), true)).toBe('unsentWorking')
  })
})
