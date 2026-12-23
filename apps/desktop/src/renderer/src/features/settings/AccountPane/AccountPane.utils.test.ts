import { it, expect, describe } from 'vitest'

import { spacedNumber } from './AccountPane.utils'

describe('слова раздела аккаунта', () => {
  it('число сверки - двумя тройками', () => {
    expect(spacedNumber('739204')).toBe('739 204')
  })
})
