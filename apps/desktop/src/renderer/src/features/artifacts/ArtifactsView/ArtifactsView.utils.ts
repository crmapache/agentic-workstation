import type { ArtifactCard } from '@shared/artifacts'
import { erasedAt, TRASH_DAYS } from '@shared/artifacts'
import { DAY_MS } from '@shared/time-units'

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
    .filter((card) => filter === 'all' || filter === 'trash' || card.access === filter)
    .filter((card) => query.trim() === '' || matches(card, query.trim(), kindLabel(card)))
    .toSorted((a, b) =>
      filter === 'trash' ? (b.trashedAt ?? 0) - (a.trashedAt ?? 0) : b.changedAt - a.changedAt,
    )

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

/** Сколько дней странице ещё лежать в корзине, считая начатый. Часы вида отстают на минуту - не 31 день. */
export const daysLeft = (card: ArtifactCard, now: number): number => {
  const days = Math.ceil((erasedAt(card.trashedAt ?? now) - now) / DAY_MS)

  return Math.min(TRASH_DAYS, Math.max(1, days))
}
