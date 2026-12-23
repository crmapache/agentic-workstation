import type { AccountSpace } from '@shared/account'

import { MEGABYTE, SPACE_HIGH_SHARE } from './account-space.constants'

/** Насколько занято место: спокойно, скоро кончится, кончилось. */
export type SpaceLevel = 'ok' | 'high' | 'full'

/** Занято всего: обещанное начатым загрузкам уже не свободно. */
export const usedOf = (space: AccountSpace): number =>
  space.records + space.files + space.artifacts + space.reserved

/** «4.8 MB», «120 KB», «0 MB»: одна десятая - дальше человеку не важно. */
export const spaceLabel = (bytes: number): string => {
  if (bytes === 0) return '0 MB'
  if (bytes < MEGABYTE / 10) return `${Math.max(1, Math.round(bytes / 1024))} KB`

  return `${(bytes / MEGABYTE).toFixed(1).replace(/\.0$/, '')} MB`
}

/** Место кончается или кончилось: файлам и артефактам достаётся всё, кроме запаса записей. */
export const spaceLevel = (space: AccountSpace): SpaceLevel => {
  const share = usedOf(space) / space.limit

  return share >= 1 ? 'full' : share >= SPACE_HIGH_SHARE ? 'high' : 'ok'
}
