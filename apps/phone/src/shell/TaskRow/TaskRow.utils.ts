import type { TFunction } from 'i18next'

/**
 * Чего ждёт задача: карточки - номерами несделанных, за ними обстоятельства словами (ADR 0274):
 * «Waits #459, #460, reply from Kory». Без номера (не выдан) - числом: «Waits for 2 tasks».
 */
export const waitsText = (
  t: TFunction,
  waits: readonly (number | null)[],
  obstacles: readonly string[] = [],
): string => {
  const numbers = waits.filter((one): one is number => one !== null)

  if (numbers.length < waits.length)
    return [t('tracker.waitsCount', { count: waits.length }), ...obstacles].join(', ')

  return t('tracker.waitsFor', {
    names: [...numbers.map((one) => `#${one}`), ...obstacles].join(', '),
  })
}
