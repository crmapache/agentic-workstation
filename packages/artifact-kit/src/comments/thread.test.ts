import { it, expect, describe } from 'vitest'

import { commentAct } from './act.ts'
import { aiSign } from './ai-signs.ts'
import { wordsShape } from './place.ts'
import { OWNER, sideOf } from './thread.ts'

const words = { id: '0f8fad5b-d9cb-469f-a165-70867728950e', by: 'Claude', text: 'Done' }

describe('кто написал комментарий', () => {
  it('ответ ИИ - сторона автора, но не сам автор', () => {
    expect(sideOf({ uid: OWNER })).toBe('author')
    expect(sideOf({ uid: OWNER, ai: 'claude' })).toBe('ai')
  })

  it('гость, назвавшийся ИИ, остаётся гостем', () => {
    expect(sideOf({ uid: 'g1', ai: 'claude' })).toBe('guest')
    expect(wordsShape.safeParse({ ...words, ai: 'claude' }).success).toBe(false)
  })

  it('действие несёт любого провайдера, но не что угодно', () => {
    const reply = (ai: string) =>
      commentAct.safeParse({
        act: 'reply',
        threadId: words.id,
        message: { ...words, uid: OWNER, time: 1, ai },
      }).success

    expect(['claude', 'opencode', 'new-one'].map(reply)).toEqual([true, true, true])
    expect(['', '<b>', 'x'.repeat(40)].map(reply)).toEqual([false, false, false])
  })

  it('незнакомый ИИ - с общим значком', () => {
    expect(aiSign('constructor')).toBe(aiSign('ai'))
    expect(aiSign('claude')).not.toBe(aiSign('ai'))
  })
})
