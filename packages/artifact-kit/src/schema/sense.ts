import type { Block } from './registry.ts'

/**
 * То, что схема сама не видит: длины рядов сходятся с подписями, индексы указывают на своё, сроки
 * не задом наперёд. Без этого график молча нарисовал бы дыру.
 */
const rowsMatch = (cats: readonly unknown[], series: readonly { values: readonly unknown[] }[]) =>
  series.flatMap((one, i) =>
    one.values.length === cats.length
      ? []
      : [`series[${i}].values has ${one.values.length} numbers, cats has ${cats.length}`],
  )

export const problemsOf = (block: Block): string[] => {
  switch (block.type) {
    case 'lines':
    case 'areas':
    case 'columns':
      return rowsMatch(block.cats, block.series)
    case 'radar':
      return rowsMatch(block.axes, block.series).map((text) => text.replace('cats', 'axes'))
    case 'heat':
      return [
        ...(block.values.length === block.rows.length
          ? []
          : [`values has ${block.values.length} lists, rows has ${block.rows.length}`]),
        ...block.values.flatMap((row, i) =>
          row.length === block.cols.length
            ? []
            : [`values[${i}] has ${row.length} numbers, cols has ${block.cols.length}`],
        ),
      ]
    case 'shares':
      return block.items.flatMap((item, i) =>
        item.values.length === block.parts.length
          ? []
          : [
              `items[${i}].values has ${item.values.length} numbers, parts has ${block.parts.length}`,
            ],
      )
    case 'table':
      return [...block.rows, ...(block.total ? [block.total] : [])].flatMap((row, i) =>
        row.length === block.head.length
          ? []
          : [`row ${i + 1} has ${row.length} cells, head has ${block.head.length}`],
      )
    case 'features':
      return [
        ...(block.best !== undefined && block.best >= block.head.length
          ? [`best is ${block.best}, head has only ${block.head.length}`]
          : []),
        ...block.rows.flatMap((row, i) =>
          row.cells.length === block.head.length
            ? []
            : [`rows[${i}].cells has ${row.cells.length}, head has ${block.head.length}`],
        ),
      ]
    case 'gantt':
      return [
        ...(block.from < block.to ? [] : ['"from" must be before "to"']),
        ...block.rows.flatMap((row, i) => {
          if (row.at) return []
          if (!row.start || !row.end)
            return [`rows[${i}] needs start and end, or at for a milestone`]

          return row.start <= row.end ? [] : [`rows[${i}] ends before it starts`]
        }),
      ]
    case 'sequence':
      return block.messages.flatMap((message, i) =>
        Math.max(message.from, message.to) < block.actors.length && message.from !== message.to
          ? []
          : [
              `messages[${i}]: from and to are different indexes in actors, 0 to ${block.actors.length - 1}`,
            ],
      )
    case 'profile':
      return block.points.some(
        (point, i) => i > 0 && point.x <= (block.points[i - 1]?.x ?? -Infinity),
      )
        ? ['points must go by x from left to right']
        : []
    case 'dots':
      return block.points.some(
        (point) => (point.group ?? 0) >= Math.max(1, block.groups?.length ?? 1),
      )
        ? ['group is an index in groups']
        : []
    default:
      return []
  }
}
