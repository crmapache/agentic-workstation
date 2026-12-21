import { it, expect, describe } from 'vitest'

import { withFavorite, foldersOfMoves, movedFavorites, parseFavorites } from './favorites-state'

const NOTHING: ReadonlySet<string> = new Set()

describe('избранное: чистые переходы', () => {
  it('файл с диска: негодное отбрасывается, пустые списки не держатся', () => {
    expect(
      parseFavorites({ '/repo': ['a.ts', 'a.ts', 7, ''], '/empty': [], '/bad': 'a.ts' }),
    ).toEqual({ '/repo': ['a.ts'] })
    expect(parseFavorites(null)).toEqual({})
    expect(parseFavorites(['a.ts'])).toEqual({})
  })

  it('отметить дважды - одна запись; снять - только названное', () => {
    expect(withFavorite(['a.ts'], ['src', 'a.ts'], true)).toEqual(['a.ts', 'src'])
    expect(withFavorite(['a.ts', 'src', 'src/b.ts'], ['src'], false)).toEqual(['a.ts', 'src/b.ts'])
  })

  it('перенос из дерева: сам файл, папка и отмеченное внутри неё - на новых местах', () => {
    const moves = [
      { from: 'src', to: 'lib/src' },
      { from: 'a.ts', to: 'b.ts' },
    ]

    expect(movedFavorites(['src', 'src/ui/x.ts', 'srcx', 'a.ts'], moves, NOTHING)).toEqual([
      'lib/src',
      'lib/src/ui/x.ts',
      'srcx',
      'b.ts',
    ])
  })

  it('папку перенесли вне IDE: новое место - по её файлам, в спорном случае по большинству', () => {
    const moves = [
      { from: 'ui/a.ts', to: 'kit/a.ts' },
      { from: 'ui/b/c.ts', to: 'kit/b/c.ts' },
      { from: 'ui/lost.ts', to: 'other/lost.ts' },
    ]

    expect(foldersOfMoves(['ui', 'ui/a.ts', 'uix'], moves)).toEqual(['ui'])
    expect(movedFavorites(['ui', 'ui/a.ts'], moves, new Set(['ui']))).toEqual(['kit', 'kit/a.ts'])
  })

  it('из папки ушла часть файлов, а она на месте - отметка остаётся на ней', () => {
    expect(movedFavorites(['ui'], [{ from: 'ui/a.ts', to: 'kit/a.ts' }], NOTHING)).toEqual(['ui'])
  })

  it('файлы папки переименованы до неузнаваемости - отметка ждёт на старом месте', () => {
    expect(movedFavorites(['ui'], [{ from: 'ui/a.ts', to: 'kit/z.ts' }], new Set(['ui']))).toEqual([
      'ui',
    ])
  })
})
