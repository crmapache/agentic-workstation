import { it, expect, describe } from 'vitest'

import { snippetPieces } from './snippet'

describe('кусок находки режется на закрашенное и нет', () => {
  it('найденные слова - отдельно, текст между ними - как был', () => {
    expect(snippetPieces('why the balance is hidden', [[8, 15]])).toEqual([
      { text: 'why the ', hit: false },
      { text: 'balance', hit: true },
      { text: ' is hidden', hit: false },
    ])
    expect(
      snippetPieces('ab', [
        [0, 1],
        [1, 2],
      ]),
    ).toEqual([
      { text: 'a', hit: true },
      { text: 'b', hit: true },
    ])
  })

  it('кривые пары пропускаются, текст не теряется', () => {
    expect(snippetPieces('short', [[3, 40]])).toEqual([{ text: 'short', hit: false }])
    expect(
      snippetPieces('ab', [
        [1, 2],
        [0, 1],
      ]),
    ).toEqual([
      { text: 'a', hit: false },
      { text: 'b', hit: true },
    ])

    const pieces = snippetPieces('hello world', [
      [6, 11],
      [2, 4],
      [3, 3],
      [9, 40],
    ])

    expect(pieces.map((piece) => piece.text).join('')).toBe('hello world')
    expect(pieces.filter((piece) => piece.hit).map((piece) => piece.text)).toEqual(['world'])
    expect(snippetPieces('', [])).toEqual([])
  })
})
