import type { NextActiveIndex } from '../ListBox/ListBox.types'
import type { IconGroup, IconOption } from './IconField.types'

/** Подходит ли значок под запрос: имя или слово поиска, без учёта регистра. */
const matches = ({ label, keywords = [] }: IconOption, needle: string): boolean =>
  [label, ...keywords].some((text) => text.toLowerCase().includes(needle))

/** Группы под запрос; пустые пропадают вместе с заголовком. */
export const filterIcons = (groups: readonly IconGroup[], query: string): IconGroup[] => {
  const needle = query.trim().toLowerCase()

  return groups
    .map(({ title, options }) => ({
      title,
      options: needle ? options.filter((option) => matches(option, needle)) : options,
    }))
    .filter(({ options }) => options.length > 0)
}

/**
 * Номера вариантов по рядам, как они стоят на экране: leading строк во всю ширину (подобрать
 * самому), дальше каждая группа - своими рядами по columns, последний ряд группы бывает короче.
 */
export const iconRows = (
  groupSizes: readonly number[],
  columns: number,
  leading: number,
): number[][] => {
  const rows = Array.from({ length: leading }, (_, index) => [index])
  let next = leading

  for (const size of groupSizes) {
    for (let start = 0; start < size; start += columns) {
      rows.push(
        Array.from({ length: Math.min(columns, size - start) }, (_, index) => next + start + index),
      )
    }

    next += size
  }

  return rows
}

/**
 * Стрелки по сетке: вниз и вверх - в тот же столбец соседнего ряда (в коротком - в последний),
 * влево и вправо - к соседу, всё по кругу. Не стрелка - null: клавиша поля поиска.
 */
export const gridNextIndex =
  (rows: readonly (readonly number[])[]): NextActiveIndex =>
  (key, current, count) => {
    if (count === 0) return null
    if (key === 'ArrowRight') return (current + 1) % count
    if (key === 'ArrowLeft') return current <= 0 ? count - 1 : current - 1
    if (key !== 'ArrowDown' && key !== 'ArrowUp') return null

    const from = rows.findIndex((row) => row.includes(current))

    if (from < 0) return 0

    const column = rows[from]?.indexOf(current) ?? 0
    const step = key === 'ArrowDown' ? 1 : rows.length - 1
    const target = rows[(from + step) % rows.length] ?? []

    return target[Math.min(column, target.length - 1)] ?? null
  }
