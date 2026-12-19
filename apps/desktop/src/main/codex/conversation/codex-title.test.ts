import { it, expect, describe } from 'vitest'

import type { ModelInfo } from '@shared/conversation'

import { titleOf, titleChoice, titleQuestion } from './codex-title'

const model = (value: string, efforts?: ModelInfo['efforts']): ModelInfo => ({
  value,
  displayName: value,
  description: '',
  efforts,
})

describe('имя вкладки Codex (ADR 0249)', () => {
  it('модель - новейшая самого лёгкого уровня, усилие - самое лёгкое из её уровней', () => {
    const models = [
      model('gpt-6.3-astra', ['low', 'high']),
      model('gpt-6-luna', ['low', 'medium']),
      model('gpt-5.6-luna', ['minimal', 'low']),
      model('gpt-6.2-sol', ['low']),
    ]

    expect(titleChoice(models)).toEqual({ model: 'gpt-6-luna', effort: 'low' })
    expect(titleChoice([model('gpt-6-luna', ['minimal', 'low'])])).toEqual({
      model: 'gpt-6-luna',
      effort: 'minimal',
    })
  })

  it('каталога или знакомых уровней нет - модель и усилие Codex по умолчанию', () => {
    expect(titleChoice([])).toEqual({ model: '', effort: '' })
    expect(titleChoice([model('o9-preview')])).toEqual({ model: '', effort: '' })
  })

  it('ответ - одной строкой без кавычек и точки; не ответила - null', () => {
    expect(titleOf({ title: '"Смешные ники ботов."' })).toBe('Смешные ники ботов')
    expect(titleOf({ title: 'Funny\nbot names' })).toBe('Funny bot names')
    expect(titleOf({ title: '  ' })).toBeNull()
    expect(titleOf(null)).toBeNull()
  })

  it('вопрос несёт сообщения человека, длинное - началом', () => {
    const question = titleQuestion(['Придумай ники', 'x'.repeat(700)])

    expect(question).toContain('- Придумай ники')
    expect(question).toContain(`- ${'x'.repeat(600)}\n`.trimEnd())
    expect(question).not.toContain('x'.repeat(601))
  })
})
