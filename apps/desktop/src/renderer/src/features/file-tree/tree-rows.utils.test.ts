import { it, expect, describe } from 'vitest'

import { survivorOf, ancestorPaths, movedExpanded, withoutExpanded } from './file-tree.utils'
import {
  childRow,
  movedRow,
  pathOfRow,
  favoriteRow,
  isRowInside,
  isFavoriteRow,
  favoriteRowsOf,
} from './tree-rows.utils'

/** Адреса строк избранного (ADR 0266): один путь на двух строках, правила дерева - те же. */

const ui = favoriteRow('src/ui')
const button = childRow(childRow(ui, 'forms'), 'Button.tsx')
const NOTHING = { paths: [], lead: null, anchor: null }

describe('адреса строк дерева', () => {
  it('в дереве проекта адрес - путь; отмеченный файл и он же внутри папки - разные строки', () => {
    const own = favoriteRow('src/ui/forms/Button.tsx')

    expect(childRow('', 'src')).toBe('src')
    expect(childRow('src', 'a.ts')).toBe('src/a.ts')
    expect(pathOfRow('src/a.ts')).toBe('src/a.ts')
    expect(pathOfRow(button)).toBe('src/ui/forms/Button.tsx')
    expect(pathOfRow(own)).toBe('src/ui/forms/Button.tsx')
    expect(own).not.toBe(button)
    expect([ui, own, button, 'src'].map(isFavoriteRow)).toEqual([true, true, false, false])
  })

  it('отметка - одна часть адреса: над ней папок нет, внутри неё - как в дереве', () => {
    expect(ancestorPaths(ui)).toEqual([])
    expect(ancestorPaths(button)).toEqual([ui, childRow(ui, 'forms')])
  })

  it('перенос: отметка и раскрытое в ней едут следом, унесённое из неё - больше не её строка', () => {
    expect(movedRow('src/a.ts', 'src', 'lib')).toBe('lib/a.ts')
    expect(movedRow(button, 'src', 'lib')).toBe(
      childRow(childRow(favoriteRow('lib/ui'), 'forms'), 'Button.tsx'),
    )
    expect(movedRow(button, 'src/ui/forms/Button.tsx', 'src/ui/Button.tsx')).toBe(
      childRow(ui, 'Button.tsx'),
    )
    expect(movedRow(button, 'src/ui/forms', 'lib/forms')).toBeNull()
    expect(movedRow(ui, 'src/ui/forms', 'lib/forms')).toBe(ui)
    expect(movedExpanded([ui, childRow(ui, 'forms')], 'src/ui/forms', 'lib/forms')).toEqual([ui])
  })

  it('корзина судит по пути, а не по адресу: уходят обе строки файла', () => {
    const own = favoriteRow('src/ui/forms/Button.tsx')
    const rows = [ui, childRow(ui, 'forms'), button, own, favoriteRow('README.md')]

    expect(withoutExpanded(rows, 'src/ui/forms')).toEqual([ui, favoriteRow('README.md')])
  })

  it('сосед - у той строки, над которой действовали, а не у файла внутри папки выше', () => {
    const own = favoriteRow('src/ui/forms/Button.tsx')
    const inner = childRow(ui, 'index.ts')
    const readme = favoriteRow('README.md')
    const rows = [ui, childRow(ui, 'forms'), button, inner, own, readme]
    const gone = (row: string) => isRowInside(row, ['src/ui/forms/Button.tsx'])

    expect(survivorOf(rows, gone, own)).toBe(readme)
    expect(survivorOf(rows, gone, button)).toBe(inner)
    expect(survivorOf(rows, gone, readme)).toBe(inner)
  })

  it('строка для пути: рядом с выделенным, иначе сама отметка, иначе папка; мимо - ничего', () => {
    const own = favoriteRow('src/ui/a.ts')
    const roots = [favoriteRow('src'), ui, own]
    const inside = childRow(ui, 'a.ts')

    expect(favoriteRowsOf(['src/ui/a.ts'], roots, { ...NOTHING, lead: ui })).toEqual([inside])
    expect(favoriteRowsOf(['src/ui/a.ts'], roots, NOTHING)).toEqual([own])
    expect(favoriteRowsOf(['src/b.ts', 'lib/c.ts'], roots, NOTHING)).toEqual([
      childRow(favoriteRow('src'), 'b.ts'),
    ])
  })
})
