/**
 * Цифры кода из набранного или вставленного: «482 916», «Your code: 482916». Лишнее спереди
 * уходит: код в тексте стоит последним.
 */
export const codeDigits = (text: string, length: number): string => {
  const digits = text.replace(/\D/g, '')

  return digits.length > length ? digits.slice(-length) : digits
}
