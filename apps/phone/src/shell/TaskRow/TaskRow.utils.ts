import type { TFunction } from 'i18next'

/**
 * Кого ждёт задача - номерами несделанных: «Waits #459, #460». Без номера (не выдан) - числом:
 * «Waits 2 tasks».
 */
export const waitsText = (t: TFunction, waits: readonly (number | null)[]): string => {
  const numbers = waits.filter((one): one is number => one !== null)

  return numbers.length === waits.length && numbers.length > 0
    ? t('tracker.waitsFor', { numbers: numbers.map((one) => `#${one}`).join(', ') })
    : t('tracker.waitsCount', { count: waits.length })
}
