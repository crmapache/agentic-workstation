import { it, expect, describe } from 'vitest'

import { sharedAccountId } from '@shared/shared-account'

import { assertAccountId } from './account-ids'

describe('id аккаунта из окна', () => {
  it('свой, обычный вход и чужой по ключу - проходят', () => {
    for (const id of ['', '0123456789abcdef', sharedAccountId('AAAAAAAAAAAAAAAAAAAAAA')]) {
      expect(assertAccountId(id)).toBe(id)
    }
  })

  it.each(['../x', 'shared:', 'shared:../../etc', 'other:AAAAAAAAAAAAAAAAAAAAAA', 7])(
    'остальное - отказ: %s',
    (id) => {
      expect(() => assertAccountId(id)).toThrow()
    },
  )
})
