/**
 * Место вкладки панели в полосе - чистые функции. Вкладка помнит соседей слева (группы
 * разговоров и другие вкладки панели), а не номер: закрылся сосед - она встаёт за
 * последним из оставшихся левых, а не съезжает на чужое место. Новая группа разговоров
 * встаёт в конец полосы - правее вкладки, как и в ACC.
 */

/** Вкладка панели, как её видит порядок: id и соседи слева в момент последней расстановки. */
export type PanelPlace = { id: string; unitsLeft: readonly string[] }

/**
 * Полоса проекта по единицам: группы разговоров по порядку, вкладки панели - каждая за
 * последним из своих левых соседей, что ещё стоит (нет ни одного - в начало). Вкладки
 * ставятся в том порядке, в каком стояли: сосед слева уже на месте, когда до неё доходит.
 */
export const stripOrder = (groups: readonly string[], panels: readonly PanelPlace[]): string[] => {
  const order = [...groups]

  for (const panel of panels) {
    const left = new Set(panel.unitsLeft)
    const last = order.findLastIndex((unit) => left.has(unit))

    order.splice(last + 1, 0, panel.id)
  }

  return order
}

/** Соседи слева каждой вкладки панели по готовой полосе - в порядке полосы. */
export const placesOf = (order: readonly string[], panelIds: ReadonlySet<string>): PanelPlace[] =>
  order.flatMap((unit, index) =>
    panelIds.has(unit) ? [{ id: unit, unitsLeft: order.slice(0, index) }] : [],
  )

/**
 * Единица - перед before (null - в конец). null в ответе - ничего не сдвинулось. Внутрь
 * группы ничего не встаёт: единица полосы - группа целиком.
 */
export const moveUnit = (
  order: readonly string[],
  unit: string,
  before: string | null,
): string[] | null => {
  if (!order.includes(unit) || unit === before) return null

  const rest = order.filter((item) => item !== unit)
  const at = before === null ? -1 : rest.indexOf(before)
  const next = at < 0 ? [...rest, unit] : [...rest.slice(0, at), unit, ...rest.slice(at)]

  return next.every((item, index) => order[index] === item) ? null : next
}

/** Кого выбрать, когда закрыли эту: соседа справа, у последней - слева; null - никого. */
export const unitBeside = (order: readonly string[], unit: string): string | null => {
  const at = order.indexOf(unit)

  if (at < 0) return null

  return order[at + 1] ?? order[at - 1] ?? null
}
