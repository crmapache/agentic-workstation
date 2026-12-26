import type { ScenarioSchedule } from './scenarios'

/** Час, как его держат форма и запись: минуты от полуночи, ритм и день недели (1 - понедельник). */
export type ScheduledHour = Pick<ScenarioSchedule, 'at' | 'repeat' | 'weekday'>

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(Math.round(value), min), max)

/** Подходит ли день ритму: «по будням», «раз в неделю», остальное - любой. */
const fits = (day: Date, hour: ScheduledHour): boolean => {
  const weekday = day.getDay() || 7

  if (hour.repeat === 'weekdays') return weekday <= 5

  return hour.repeat !== 'weekly' || weekday === clamp(hour.weekday, 1, 7)
}

/**
 * Ближайший срок отложенного запуска строго после from, по местным часам машины. Одна функция на
 * главный процесс (он запускает) и окно (оно обещает «next Mon 23:15»). Следующий день берётся
 * календарём, а не прибавлением суток: в день перевода стрелок назад в сутках 25 часов, и «завтра»
 * оставалось бы сегодня - со сроком в прошлом.
 */
export const nextHourDue = (hour: ScheduledHour, from: number): number => {
  const minutes = clamp(hour.at, 0, 24 * 60 - 1)
  const start = new Date(from)

  // Неделя и запас: сегодняшний час мог пройти, а нужный день недели - только что.
  for (let offset = 0; offset <= 8; offset += 1) {
    const day = new Date(
      start.getFullYear(),
      start.getMonth(),
      start.getDate() + offset,
      Math.floor(minutes / 60),
      minutes % 60,
    )

    if (day.getTime() > from && fits(day, hour)) return day.getTime()
  }

  return 0
}
