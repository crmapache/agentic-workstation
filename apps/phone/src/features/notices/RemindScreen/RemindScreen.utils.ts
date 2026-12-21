/** Напоминание по умолчанию - через час, на ровном часе: «в 15:00», а не «в 14:37». */
const DEFAULT_AHEAD_MS = 60 * 60 * 1000

const pad = (part: number) => String(part).padStart(2, '0')

/** Дата и время поля по часам телефона: «2026-12-20» и «15:00». */
export const fieldsOf = (at: number): { date: string; time: string } => {
  const moment = new Date(at)

  return {
    date: `${moment.getFullYear()}-${pad(moment.getMonth() + 1)}-${pad(moment.getDate())}`,
    time: `${pad(moment.getHours())}:${pad(moment.getMinutes())}`,
  }
}

/** Следующий ровный час после часа от сейчас. */
export const defaultMoment = (now: number): number => {
  const moment = new Date(now + DEFAULT_AHEAD_MS)

  moment.setMinutes(0, 0, 0)

  return moment.getTime()
}

/**
 * Момент из полей по часам телефона (там, где человек сейчас); кривая дата или время - null.
 * Часы IDE могут разойтись с телефонными: в команду момент уходит с поправкой (offset).
 */
export const momentOf = (date: string, time: string): number | null => {
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  const clock = /^(\d{2}):(\d{2})$/.exec(time)

  if (!day || !clock) return null

  const [, year, month, dayOf] = day.map(Number)
  const [, hours, minutes] = clock.map(Number)
  const moment = new Date(year ?? 0, (month ?? 1) - 1, dayOf ?? 1, hours ?? 0, minutes ?? 0)

  return Number.isNaN(moment.getTime()) || moment.getDate() !== dayOf ? null : moment.getTime()
}
