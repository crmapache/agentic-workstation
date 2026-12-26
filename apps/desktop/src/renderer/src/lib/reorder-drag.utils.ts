/** Перед кем встать, чтобы оказаться на месте place; null - в конец. */
export const beforeOf = (ids: readonly string[], from: number, place: number): string | null =>
  ids.filter((_, index) => index !== from)[place] ?? null
