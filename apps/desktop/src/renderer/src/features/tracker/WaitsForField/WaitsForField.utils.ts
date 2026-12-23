import type { TrackerCard, TrackerBoard, TrackerCardRef, TrackerObstacle } from '@shared/tracker'
import { TRACKER_LIMITS } from '@shared/tracker'
import { cardNumberIn } from '@shared/tracker-link'
import { numberedTitle } from '@shared/tracker-text'

import type { BoardSpot, WaitOption } from './WaitsForField.types'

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

/**
 * Набранное как обстоятельство (ADR 0274); null - это поиск карточки по номеру («#412», «412», «#»)
 * или ничего. Пробелы и переносы сводит так же, как главный процесс.
 */
export const obstacleTextOf = (query: string): string | null => {
  const text = query.replace(/\s+/g, ' ').trim()

  return text && text !== '#' && cardNumberIn(text) === null ? text : null
}

/** Карточка с набранным номером среди тех, кого можно ждать: «412» и «#412» - уже выбор. */
export const spotByNumber = (spots: readonly BoardSpot[], query: string): BoardSpot | null => {
  const number = cardNumberIn(query)

  return (number !== null && spots.find((one) => one.card.number === number)) || null
}

/**
 * Обстоятельства с новым в конце. Такое уже есть - второго нет, но случившееся снова ждём: человек
 * вписал его ещё раз. Потолок полон - как было.
 */
export const withObstacle = (
  obstacles: readonly TrackerObstacle[],
  text: string,
  id: string,
): TrackerObstacle[] => {
  if (obstacles.some((one) => one.text === text))
    return obstacles.map((one) => (one.text === text ? { ...one, done: false } : one))

  return obstacles.length < TRACKER_LIMITS.obstacles
    ? [...obstacles, { id, text, done: false }]
    : [...obstacles]
}

/**
 * Варианты под полем: первым - набранное как есть, за ним карточки. Enter берёт первый, и набранная
 * фраза не превращается молча в случайную карточку с похожими словами; у номера варианта словами нет.
 */
export const waitOptionsOf = (query: string, cards: readonly BoardSpot[]): WaitOption[] => {
  const text = obstacleTextOf(query)

  return [
    ...(text ? [{ kind: 'text' as const, text }] : []),
    ...cards.map((spot) => ({ kind: 'card' as const, ...spot })),
  ]
}
