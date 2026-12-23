import type { ArtifactCard } from '@shared/artifacts'

import { matches } from '../artifacts.utils'
import type { NearDayWords } from '../../../lib/dates.utils'
import { isoDay, dayHeadingLabel } from '../../../lib/dates.utils'
import type { ArtifactFilter } from '../../../state/artifacts.store'
import type { ShelfDay } from './ArtifactsView.types'

/** Что на полке при этом доступе и поиске, свежее - первым. kindLabel - вид словом: ищут и по нему. */
export const shownCards = (
  cards: readonly ArtifactCard[],
  filter: ArtifactFilter,
  query: string,
  kindLabel: (card: ArtifactCard) => string,
): ArtifactCard[] =>
  cards
    .filter((card) => filter === 'all' || card.access === filter)
    .filter((card) => query.trim() === '' || matches(card, query.trim(), kindLabel(card)))
    .toSorted((a, b) => b.changedAt - a.changedAt)

/** Полка по дням последней правки: порядок страниц тот же, что пришёл. */
export const byDay = (
  cards: readonly ArtifactCard[],
  now: number,
  words: NearDayWords,
): ShelfDay[] => {
  const days = new Map<string, ShelfDay>()

  for (const card of cards) {
    const day = isoDay(card.changedAt)
    const known = days.get(day)

    if (known) known.cards.push(card)
    else days.set(day, { day, label: dayHeadingLabel(card.changedAt, now, words), cards: [card] })
  }

  return [...days.values()]
}
