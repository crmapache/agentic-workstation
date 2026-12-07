import { it, expect, describe } from 'vitest'

import { aliasOwners, sortAliases, splitAliases, CONNECTOR_ALIASES_MAX } from './connector-aliases'

describe('connector aliases (ADR 0152)', () => {
  it('reads the comma field as names the way the person wrote them', () => {
    expect(splitAliases(' cu , мой   комп;; Mac ,')).toEqual(['cu', 'мой комп', 'Mac'])
  })

  it('drops repeats in any letter case and the built-in names of the same connector', () => {
    expect(sortAliases(['Комп', 'КОМП', 'cu', 'mac'], ['CU']).kept).toEqual(['Комп', 'mac'])
  })

  it('does not give a name another connector already has, built-in or its own', () => {
    const owners = aliasOwners(
      [
        { id: 'computer', kind: 'computer', aliases: ['комп'] },
        { id: 'gmail', kind: 'gmail', aliases: [] },
      ],
      'gmail',
    )
    const sorted = sortAliases(['cu', 'Комп', 'почта'], [], owners)

    expect(sorted.kept).toEqual(['почта'])
    expect(sorted.taken).toEqual([
      { alias: 'cu', owner: 'computer' },
      { alias: 'Комп', owner: 'computer' },
    ])
  })

  it('keeps short names and no more than the limit', () => {
    const many = Array.from({ length: CONNECTOR_ALIASES_MAX + 2 }, (_, index) => `n${index}`)
    const sorted = sortAliases(['x'.repeat(40), ...many], [])

    expect(sorted.tooLong).toEqual(['x'.repeat(40)])
    expect(sorted.kept).toHaveLength(CONNECTOR_ALIASES_MAX)
    expect(sorted.tooMany).toBe(true)
  })
})
