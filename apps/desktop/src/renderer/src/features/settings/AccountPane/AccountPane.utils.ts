import type { TFunction } from 'i18next'

import type { AccountRefusal } from '../../../state/account.queries'

/**
 * Отказ словами; undefined - говорить нечего: «нет» в системном окне - решение человека, а
 * недокачанные файлы спрашивает своё окно.
 */
export const refusalText = (t: TFunction, refusal: AccountRefusal): string | undefined =>
  refusal && refusal.code !== 'cancelled' && refusal.code !== 'filesMissing'
    ? t(`account.errors.${refusal.code}`)
    : undefined

/** 739204 → «739 204»: так число читают и сверяют. */
export const spacedNumber = (number: string): string => `${number.slice(0, 3)} ${number.slice(3)}`
