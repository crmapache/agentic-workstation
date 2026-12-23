import { it, expect, describe } from 'vitest'

import type { ArtifactCard } from '@shared/artifacts'

import { byDay, shownCards } from './ArtifactsView.utils'

const NOW = new Date(2026, 11, 23, 15).getTime()
const HOUR = 3_600_000
const WORDS = { today: 'Today', tomorrow: 'Tomorrow', yesterday: 'Yesterday' }

const card = (id: string, hoursAgo: number, more: Partial<ArtifactCard> = {}): ArtifactCard => ({
  id,
  title: `Page ${id}`,
  kind: 'report',
  palette: 'sky',
  project: 'demo',
  access: 'private',
  link: null,
  behind: null,
  guests: true,
  createdAt: 0,
  changedAt: NOW - hoursAgo * HOUR,
  size: 1,
  comments: 0,
  fresh: false,
  waiting: false,
  cover: {},
  version: 'v1',
  ...more,
})

const cards = [
  card('old', 30),
  card('new', 1, { access: 'public', title: 'Prices of storage' }),
  card('mid', 2, { kind: 'plan' }),
]
const ids = (list: readonly ArtifactCard[]) => list.map(({ id }) => id)
const kind = ({ kind }: ArtifactCard) => (kind === 'plan' ? 'Plan' : 'Report')

describe('полка артефактов', () => {
  it('свежее - первым, доступ сужает', () => {
    expect(ids(shownCards(cards, 'all', '', kind))).toEqual(['new', 'mid', 'old'])
    expect(ids(shownCards(cards, 'public', '', kind))).toEqual(['new'])
  })

  it('поиск - слова в любом порядке: название, вид, проект', () => {
    expect(ids(shownCards(cards, 'all', 'storage prices', kind))).toEqual(['new'])
    expect(ids(shownCards(cards, 'all', ' plan demo ', kind))).toEqual(['mid'])
    expect(ids(shownCards(cards, 'all', 'nothing', kind))).toEqual([])
  })

  it('по дням местного времени, порядок страниц прежний', () => {
    const days = byDay(shownCards(cards, 'all', '', kind), NOW, WORDS)

    expect(days.map(({ label, cards }) => [label, ids(cards)])).toEqual([
      ['Today', ['new', 'mid']],
      ['Yesterday', ['old']],
    ])
  })
})
