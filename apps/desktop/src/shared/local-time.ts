const pad = (value: number) => String(value).padStart(2, '0')

/**
 * Момент - местным временем машины со сдвигом пояса: «2026-11-19T09:00:00-06:00». Для модели: она
 * пересказывает время человеку, и Z на конце переводила бы в его часы с ошибкой. 0 - пусто.
 * Человеку на экране час пишут общие функции окна (`lib/dates.utils.ts`).
 */
export const localIso = (ms: number): string => {
  if (!ms) return ''

  const at = new Date(ms)
  const offset = -at.getTimezoneOffset()
  const sign = offset >= 0 ? '+' : '-'
  const shift = Math.abs(offset)
  const date = `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`
  const clock = `${pad(at.getHours())}:${pad(at.getMinutes())}:${pad(at.getSeconds())}`

  return `${date}T${clock}${sign}${pad(Math.floor(shift / 60))}:${pad(shift % 60)}`
}

/**
 * Момент для модели словами: «Friday 2026-12-26 09:32», местным временем. День недели назван: сама
 * модель считает его с ошибками.
 */
export const localMoment = (ms: number): string => {
  const at = new Date(ms)
  const day = at.toLocaleDateString('en-US', { weekday: 'long' })
  const date = `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`

  return `${day} ${date} ${pad(at.getHours())}:${pad(at.getMinutes())}`
}
