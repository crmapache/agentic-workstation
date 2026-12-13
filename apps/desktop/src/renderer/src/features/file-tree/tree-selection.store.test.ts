import { it, expect, describe, beforeEach } from 'vitest'

import { ROOT_FOCUS, selectionOf, useTreeSelectionStore } from './tree-selection.store'

/** Выделение дерева (ADR 0189): ⌘-щелчок, свёрнутая папка, перенос и возврат фокуса. */

const store = () => useTreeSelectionStore.getState()

beforeEach(() => {
  useTreeSelectionStore.setState({ byProject: {}, focusWanted: null })
})

describe('выделение дерева', () => {
  it('⌘-щелчок снимает строку - ведущей и фокусом становится оставшаяся, а не снятая', () => {
    store().select('p', ['a'])
    store().toggle('p', 'b')
    store().toggle('p', 'c')
    store().toggle('p', 'c')

    expect(selectionOf('p')).toEqual({ paths: ['a', 'b'], lead: 'b', anchor: 'b' })
    expect(store().focusWanted).toEqual({ projectId: 'p', path: 'b' })
  })

  it('свёрнутая папка забирает выделенное внутри себя; перенос и корзина ведут его следом', () => {
    store().select('p', ['src/a.ts', 'src/ui/b.ts', 'README.md'], { lead: 'src/ui/b.ts' })
    store().collapsed('p', 'src')

    expect(selectionOf('p')).toEqual({ paths: ['src', 'README.md'], lead: 'src', anchor: 'src' })

    store().moved('p', 'src', 'lib/src')
    store().removed('p', 'README.md')

    expect(selectionOf('p').paths).toEqual(['lib/src'])
  })

  it('окно закрылось: фокус ведущей строке, а без неё - самому дереву', () => {
    store().refocus('p')

    expect(store().focusWanted).toEqual({ projectId: 'p', path: ROOT_FOCUS })

    store().select('p', ['a'])
    store().refocus('p')

    expect(store().focusWanted).toEqual({ projectId: 'p', path: 'a' })
  })
})
