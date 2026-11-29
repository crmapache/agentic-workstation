import { it, expect, describe } from 'vitest'

import { asQuestion, WALKTHROUGH_TOOLS, WALKTHROUGH_READ_TOOLS } from './walkthrough-tools'

describe('walkthrough tools (ADR 0135)', () => {
  // Синтез произносит вопрос вопросом только со знаком вопроса в конце (замер 2026-11-26).
  it('ends every question with a question mark', () => {
    expect(asQuestion('Понятно')).toBe('Понятно?')
    expect(asQuestion('  Отправляем письмо.  ')).toBe('Отправляем письмо?')
    expect(asQuestion('Is it clear?')).toBe('Is it clear?')
    expect(asQuestion('わかりますか？')).toBe('わかりますか？')
  })

  it('highlights instead of the marker, and every highlight has its words', () => {
    const names = WALKTHROUGH_TOOLS.map((tool) => tool.name)

    expect(names).toEqual([
      'highlight',
      'show',
      'clear',
      'ask',
      'wait_for_user',
      'user_marks',
      'finish',
      'start',
    ])
    expect(WALKTHROUGH_TOOLS[0]?.inputSchema['required']).toContain('say')
  })

  // ADR 0138: кусок показа нажимает и печатает - спрашивается, как Computer Use; ADR 0142: start
  // открывает микрофон - без вопроса только из скилла walkthrough; прочее - нет.
  it('asks before a piece of the show and before a call, and never before the rest', () => {
    const writes = WALKTHROUGH_TOOLS.filter((tool) => tool.access !== 'read').map(
      (tool) => tool.name,
    )

    expect(writes).toEqual(['show', 'start'])
    expect(WALKTHROUGH_READ_TOOLS).not.toContain('show')
    expect(WALKTHROUGH_READ_TOOLS).not.toContain('start')
    expect(WALKTHROUGH_READ_TOOLS).toContain('highlight')
  })
})
