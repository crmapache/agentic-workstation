import type { TrackerCard, TrackerBoard, TrackerCardRef } from '@shared/tracker'
import { numberedTitle } from '@shared/tracker-link'

import type { BoardSpot } from './WaitsForField.types'

/** Все карточки открытой доски (проекты не из архива) с их группами, по порядку доски. */
export const boardSpots = (board: TrackerBoard): BoardSpot[] =>
  board.projects.flatMap((project) =>
    project.flows.flatMap((flow) =>
      flow.groups.flatMap((group) => group.tasks.map((card) => ({ card, group }))),
    ),
  )

/**
 * Ждёт ли from (сама или через тех, кого ждёт) карточку target: тогда target не может ждать from -
 * обе ждали бы друг друга вечно. То же правило проверит главный процесс.
 */
export const waitsOn = (
  byId: ReadonlyMap<string, TrackerCard>,
  from: string,
  target: string,
): boolean => {
  const seen = new Set<string>()
  const walk = (id: string): boolean => {
    if (id === target) return true
    if (seen.has(id)) return false

    seen.add(id)

    return (byId.get(id)?.blockedBy ?? []).some(walk)
  }

  return walk(from)
}

/**
 * Кого можно добавить: не сама карточка, не уже выбранные и не те, что сами её ждут; по запросу -
 * номер («#412», «412») или слова заголовка, без учёта регистра. Не больше limit.
 */
export const candidatesOf = (
  spots: readonly BoardSpot[],
  cardId: string | null,
  chosen: readonly string[],
  query: string,
  limit: number,
): BoardSpot[] => {
  const needle = query.trim().replace(/^#/, '').toLowerCase()
  const byId = new Map(spots.map(({ card }) => [card.id, card]))

  return spots
    .filter(
      ({ card }) =>
        card.id !== cardId &&
        !chosen.includes(card.id) &&
        (cardId === null || !waitsOn(byId, card.id, cardId)) &&
        (!needle || numberedTitle(card).toLowerCase().includes(needle)),
    )
    .slice(0, limit)
}

/**
 * Выбранные карточки для чипов. Уже сохранённые - как их назвал главный процесс у самой карточки
 * (он знает и круг повторяющейся, ADR 0230), только что добавленные - с доски; иначе - id.
 */
export const chosenRefs = (
  value: readonly string[],
  spots: readonly BoardSpot[],
  known: readonly TrackerCardRef[],
): TrackerCardRef[] =>
  value.map((id) => {
    const saved = known.find((one) => one.id === id)
    const card = spots.find((one) => one.card.id === id)?.card

    if (saved) return saved

    return card
      ? { id, number: card.number, title: card.title, done: card.done }
      : { id, number: null, title: id, done: false }
  })

/** Где в подписи варианта совпал запрос: подсветка ListBoxOption. */
export const matchOf = (label: string, query: string) => {
  const needle = query.trim().replace(/^#/, '').toLowerCase()
  const start = needle ? label.toLowerCase().indexOf(needle) : -1

  return start < 0 ? [] : [{ start, length: needle.length }]
}
