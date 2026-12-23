import type { TrackerCard } from '@shared/tracker'

/**
 * Порядок группы по ответу ИИ (ADR 0275): открытые задачи - как назвала модель, забытые ею и
 * добавленные, пока она думала, - за ними как стояли, сделанные - вниз. Задача, которая ждёт другую
 * из этой же группы, встаёт после неё, что бы модель ни ответила: выше неё её всё равно не сделать.
 */
export const sortedIds = (
  tasks: readonly Pick<TrackerCard, 'id' | 'done' | 'blockers'>[],
  answer: readonly string[],
): string[] => {
  const places = new Map(answer.map((id, index) => [id, index]))
  const placeOf = (id: string) => places.get(id) ?? answer.length
  // Сортировка устойчива: у забытых место одно, и между собой они остаются как стояли.
  const left = tasks.filter((card) => !card.done).sort((a, b) => placeOf(a.id) - placeOf(b.id))
  const open = new Set(left.map((card) => card.id))
  const sorted: string[] = []

  while (left.length > 0) {
    const ready = left.findIndex((card) =>
      card.blockers.every((one) => one.done || !open.has(one.id)),
    )
    // Круг ожидания (встречные правки двух машин): первой идёт та, что выше.
    const [next] = left.splice(Math.max(ready, 0), 1)

    if (!next) break

    open.delete(next.id)
    sorted.push(next.id)
  }

  return [...sorted, ...tasks.filter((card) => card.done).map((card) => card.id)]
}
