import { it, expect, describe } from 'vitest'

import { secretRuns } from './EntryDetails.utils'

describe('secretRuns', () => {
  it('splits a password into letters, digits and symbols', () => {
    expect(secretRuns('Ab12#$c')).toEqual([
      { kind: 'letter', text: 'Ab', at: 0 },
      { kind: 'digit', text: '12', at: 2 },
      { kind: 'symbol', text: '#$', at: 4 },
      { kind: 'letter', text: 'c', at: 6 },
    ])
  })

  it('keeps look-alikes apart: O and 0, l and 1, | and I', () => {
    expect(secretRuns('O0l1|I').map((run) => run.kind)).toEqual([
      'letter',
      'digit',
      'letter',
      'digit',
      'symbol',
      'letter',
    ])
  })

  it('treats non-Latin letters as letters and keeps an emoji whole', () => {
    expect(secretRuns('Пароль😀ñ')).toEqual([
      { kind: 'letter', text: 'Пароль', at: 0 },
      { kind: 'symbol', text: '😀', at: 6 },
      { kind: 'letter', text: 'ñ', at: 8 },
    ])
  })

  it('gives nothing for an empty value', () => {
    expect(secretRuns('')).toEqual([])
  })
})
