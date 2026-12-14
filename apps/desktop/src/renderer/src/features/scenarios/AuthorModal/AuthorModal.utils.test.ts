import { it, expect, describe } from 'vitest'

import { scopeFor, freshDraftId, draftErrorCode } from './AuthorModal.utils'

describe('номер черновика', () => {
  it('16 знаков a-z0-9, каждый раз новый', () => {
    const first = freshDraftId()

    expect(first).toMatch(/^[a-z0-9]{16}$/)
    expect(freshDraftId()).not.toBe(first)
  })
})

describe('слова отказов', () => {
  it('коды писателя узнаются, слова CLI остаются словами', () => {
    expect(draftErrorCode('timeout')).toBe('timeout')
    expect(draftErrorCode('Credit balance is too low')).toBeNull()
    expect(draftErrorCode('toString')).toBeNull()
  })
})

describe('полка нового сценария', () => {
  it('без папки проекта - только личная', () => {
    expect(scopeFor('project', true)).toBe('project')
    expect(scopeFor('project', false)).toBe('user')
  })
})
