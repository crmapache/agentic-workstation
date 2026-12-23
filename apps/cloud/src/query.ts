/**
 * Целое из параметра запроса: нет параметра - fallback; не целое из [0, max] - null. Не
 * подрезаем молча: IDE со сломанным счётчиком должна узнать об этом отказом, а не странной
 * страницей.
 */
export const intParam = (
  query: URLSearchParams,
  name: string,
  max: number,
  fallback: number,
): number | null => {
  const value = query.get(name)

  if (value === null) return fallback
  if (!/^\d{1,16}$/.test(value)) return null

  const parsed = Number(value)

  return parsed <= max ? parsed : null
}
