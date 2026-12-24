import { it, expect, beforeEach } from 'vitest'

import type { ArtifactCard, ArtifactsState, ArtifactWriting } from '@shared/artifacts'

import { useArtifactsStore } from './artifacts.store'
import { openedPages, projectArtifacts } from './artifacts.utils'

beforeEach(() => useArtifactsStore.setState({ shelves: {} }))

it('у проекта на полке свои страницы и свои просьбы', () => {
  const state = {
    isReady: true,
    items: [
      { id: 'a', projects: ['/a'], trashedAt: null },
      { id: 'shared', projects: ['/a', '/a-clone'], trashedAt: null },
      { id: 'closed', projects: [], trashedAt: null },
      { id: 'thrown', projects: ['/a'], trashedAt: 5 },
    ] as unknown as ArtifactCard[],
    writings: [{ id: 'w', projectPath: '/b' }] as unknown as ArtifactWriting[],
  } satisfies ArtifactsState
  const idsOf = (path: string) => {
    const { items, writings } = projectArtifacts(state, path)

    return [...items, ...writings].map(({ id }) => id)
  }

  expect(idsOf('/a')).toEqual(['a', 'shared'])
  expect(idsOf('/a-clone')).toEqual(['shared'])
  expect(idsOf('/b')).toEqual(['w'])
  expect(projectArtifacts(state, '/a').trash.map(({ id }) => id)).toEqual(['thrown'])
  expect(projectArtifacts(undefined, '/a')).toEqual({ items: [], trash: [], writings: [] })
})

it('открытая страница, фильтр и поиск у каждого проекта свои', () => {
  const { open, close, setQuery, setFilter } = useArtifactsStore.getState()
  open('/a', 'page', true)
  setFilter('/b', 'public')
  setQuery('/b', 'week')

  expect(useArtifactsStore.getState().shelves).toEqual({
    '/a': { openId: 'page', commentsAsk: 1, filter: 'all', query: '' },
    '/b': { openId: null, commentsAsk: 0, filter: 'public', query: 'week' },
  })
  close('/a')
  expect(useArtifactsStore.getState().shelves['/a']?.openId).toBeNull()
})

it('открытые страницы всех проектов живут вместе, и порядок вкладок их не переставляет', () => {
  const { open } = useArtifactsStore.getState()
  const state = {
    isReady: true,
    items: [
      { id: 'one', projects: ['/a'], trashedAt: null },
      { id: 'elsewhere', projects: [], trashedAt: null },
      { id: 'thrown', projects: ['/c'], trashedAt: 5 },
    ] as unknown as ArtifactCard[],
    writings: [],
  } satisfies ArtifactsState
  open('/b', 'elsewhere', true)
  open('/a', 'one')
  open('/c', 'thrown')
  const idsOf = (paths: string[]) =>
    openedPages(state, useArtifactsStore.getState().shelves, paths).map(({ projectPath, card }) => [
      projectPath,
      card.id,
    ])
  const both = [
    ['/a', 'one'],
    ['/b', 'elsewhere'],
  ]

  expect(idsOf(['/b', '/c', '/a'])).toEqual(both)
  expect(idsOf(['/a', '/b', '/c'])).toEqual(both)
  // Проект закрыли - его страница уходит из памяти.
  expect(idsOf(['/a'])).toEqual([['/a', 'one']])
  expect(openedPages(undefined, {}, ['/a'])).toEqual([])
})
