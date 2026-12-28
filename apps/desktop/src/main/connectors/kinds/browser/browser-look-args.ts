import { booleanArg, ArgumentError } from '../native-tools'
import type { ShotWish } from '../../../browser/page-shot'

/** Аргументы инструментов, которыми модель смотрит на страницу: snapshot и screenshot (ADR 0301). */

/** Номер снимка, с которым сравнить: 12 или «12», как его могла переписать модель; нет - целиком. */
export const sinceArg = (args: Record<string, unknown>): number | undefined => {
  const value = args['since']

  if (value === undefined || value === null || value === '') return undefined

  const id = typeof value === 'string' ? Number(value.trim()) : value

  if (typeof id === 'number' && Number.isInteger(id) && id > 0) return id

  throw new ArgumentError(
    '"since" must be the number of a snapshot you see above, like 12. Leave it out for the whole page.',
  )
}

/** Что снять: видимую часть, всю страницу или область вблизи. */
export const shotArg = (args: Record<string, unknown>): ShotWish => {
  const { area } = args
  const isPage = booleanArg(args, 'fullPage', false)

  if (area === undefined || area === null) return { kind: isPage ? 'page' : 'view' }

  if (isPage) throw new ArgumentError('Pass "area" or "fullPage", not both.')

  if (!Array.isArray(area) || area.length !== 4 || !area.every((item) => Number.isFinite(item))) {
    throw new ArgumentError(
      '"area" must be [left, top, right, bottom] in pixels of the screenshot of the visible part.',
    )
  }

  const [left, top, right, bottom] = area as [number, number, number, number]

  return { kind: 'area', from: { x: left, y: top }, to: { x: right, y: bottom } }
}
