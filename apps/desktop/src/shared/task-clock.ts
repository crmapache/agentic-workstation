import { TASK_STEPS, DEFAULT_STEP } from './tasks'
import type { Task, TaskWindow, TaskSchedule } from './tasks'
import { MINUTE_MS } from './time-units'

/**
 * Часы заданий: ближайший срок по ритму и что делать со сроком, который пришёл. Время - местное
 * время машины, сутки и месяцы прибавляются календарём: переход на летнее время не сдвигает
 * «в девять утра» на восемь.
 */

/** Несколько минут опоздания - это разбуженный ноутбук и такт часов, а не пропуск. */
export const GRACE_MS = 5 * MINUTE_MS

const DAY_MINUTES = 24 * 60

const clampMinutes = (at: number) =>
  Math.min(Math.max(Math.round(Number.isFinite(at) ? at : 0), 0), DAY_MINUTES - 1)

/** Тот же день в hh:mm. */
const atTime = (day: Date, minutes: number): Date => {
  const moment = new Date(day)

  moment.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0)

  return moment
}

/** Следующий календарный день в hh:mm. */
const nextDay = (day: Date, minutes: number): Date => {
  const moment = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1)

  return atTime(moment, minutes)
}

const isoWeekday = (day: Date) => day.getDay() || 7

/** Дни недели ритма; пустой набор - каждый день: неделя без дней не пустила бы задание никогда. */
const weekdaysOf = (days: readonly number[]) => new Set(days.filter((day) => day >= 1 && day <= 7))

/** Весь день interval без окон: от полуночи ровной сеткой шага. */
const ALL_DAY: TaskWindow = { from: 0, to: DAY_MINUTES - 1 }

/** Вперёд на столько дней ищется срок interval: неделя дней и запас на окно, начатое вчера. */
const REACH_DAYS = 8

/** Шаг interval, на который можно положиться: чужой - шаг по умолчанию. */
const stepOf = (every: number) => (TASK_STEPS.includes(every) ? every : DEFAULT_STEP)

/**
 * Минуты прогонов interval от полуночи дня, в который начались окна, - по возрастанию и без
 * повторов (окна могут перекрываться); окно через полночь уходит за 24:00. Сколько их - столько
 * прогонов в выбранный день.
 */
export const intervalMinutes = (schedule: Pick<TaskSchedule, 'every' | 'windows'>): number[] => {
  const step = stepOf(schedule.every)
  const windows = schedule.windows.length > 0 ? schedule.windows : [ALL_DAY]
  const minutes = new Set<number>()

  for (const window of windows) {
    const from = clampMinutes(window.from)
    const to = clampMinutes(window.to)
    const end = to < from ? to + DAY_MINUTES : to

    for (let minute = from; minute <= end; minute += step) minutes.add(minute)
  }

  return [...minutes].sort((left, right) => left - right)
}

/**
 * Ближайший прогон interval строго после from. Момент собирается календарём из полей дня и минут
 * (`new Date(y, m, d, 0, минуты)`), а не прибавлением миллисекунд: окно «9:00-18:00» остаётся им и
 * в день перевода часов, а минуты за 24:00 сами встают на следующий день.
 */
const nextInterval = (schedule: TaskSchedule, from: number): number => {
  const minutes = intervalMinutes(schedule)
  const days = weekdaysOf(schedule.days)
  const now = new Date(from)
  let best = 0

  // Со вчерашнего дня: окно через полночь, начатое вчера, ещё идёт сегодня.
  for (let offset = -1; offset <= REACH_DAYS; offset += 1) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset)

    // День начался позже лучшего срока - все его прогоны ещё позже.
    if (best > 0 && day.getTime() > best) break
    if (days.size > 0 && !days.has(isoWeekday(day))) continue

    for (const minute of minutes) {
      const moment = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, minute)

      if (moment.getTime() <= from) continue
      if (best === 0 || moment.getTime() < best) best = moment.getTime()

      break
    }
  }

  return best
}

const daysInMonth = (year: number, month: number) => new Date(year, month + 1, 0).getDate()

/** День месяца, который встаёт в этом месяце: 31-е в апреле - 30-е. */
const monthMoment = (year: number, month: number, monthDay: number, minutes: number): Date => {
  const day = Math.min(Math.max(Math.round(monthDay), 1), daysInMonth(year, month))

  return atTime(new Date(year, month, day), minutes)
}

/** YYYY-MM-DD в местную дату; null - не дата. */
export const parseDay = (text: string): Date | null => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text)

  if (!match) return null

  const [year, month, day] = [Number(match[1]), Number(match[2]) - 1, Number(match[3])]
  const date = new Date(year, month, day)

  return date.getFullYear() === year && date.getMonth() === month && date.getDate() === day
    ? date
    : null
}

/** Ближайший срок строго после from (мс); 0 - срока нет (вручную, разовый в прошлом). */
export const nextDue = (schedule: TaskSchedule, from: number): number => {
  const minutes = clampMinutes(schedule.at)
  const now = new Date(from)

  switch (schedule.repeat) {
    case 'manual':
      return 0
    case 'once': {
      const day = parseDay(schedule.date)
      const moment = day ? atTime(day, minutes).getTime() : 0

      return moment > from ? moment : 0
    }
    case 'interval':
      return nextInterval(schedule, from)
    case 'daily': {
      const today = atTime(now, minutes)

      return (today.getTime() > from ? today : nextDay(now, minutes)).getTime()
    }
    case 'weekly': {
      const days = weekdaysOf(schedule.days)
      let moment = atTime(now, minutes)

      if (moment.getTime() <= from) moment = nextDay(now, minutes)

      for (let step = 0; step < 8 && days.size > 0; step += 1) {
        if (days.has(isoWeekday(moment))) break

        moment = nextDay(moment, minutes)
      }

      return moment.getTime()
    }
    case 'monthly': {
      const here = monthMoment(now.getFullYear(), now.getMonth(), schedule.monthDay, minutes)

      if (here.getTime() > from) return here.getTime()

      return monthMoment(
        now.getFullYear(),
        now.getMonth() + 1,
        schedule.monthDay,
        minutes,
      ).getTime()
    }
  }
}

/**
 * Что делать со сроком сейчас. run - срок пришёл; catchUp - прошёл давно (IDE была закрыта,
 * машина спала), а задание наверстывает пропуск одним прогоном; missed - прошёл давно и не
 * наверстывается; wait - не пора.
 */
export type DueVerdict = 'wait' | 'run' | 'catchUp' | 'missed'

export const dueVerdict = (
  task: Pick<Task, 'enabled' | 'nextAt' | 'catchUp'>,
  now: number,
): DueVerdict => {
  if (!task.enabled || task.nextAt === 0 || task.nextAt > now) return 'wait'
  if (task.nextAt >= now - GRACE_MS) return 'run'

  return task.catchUp ? 'catchUp' : 'missed'
}

/**
 * Срок после того, как пришедший взят: следующий от «сейчас», а не от прошлого срока - пять
 * пропущенных часов не поднимают пять прогонов подряд.
 */
export const afterDue = (task: Pick<Task, 'schedule'>, now: number): number =>
  nextDue(task.schedule, now)

/** Местный день момента, YYYY-MM-DD: так разовый запуск хранит свою дату. */
const dayOf = (moment: Date): string =>
  [
    moment.getFullYear(),
    String(moment.getMonth() + 1).padStart(2, '0'),
    String(moment.getDate()).padStart(2, '0'),
  ].join('-')

/**
 * Задание после смены пояса компьютера (ADR 0293). Ритм живёт по местным часам: «каждый день в 9:00»
 * - девять утра там, где компьютер теперь, и пропуск ближайшего срока едет за сроком. Разовый - это
 * момент («через три часа», «перед звонком»): он остаётся собой, а день и час в форме пишутся
 * по-новому. Срок, который уже пришёл, не трогается: его берёт ближайший удар часов.
 */
export const inNewZone = (task: Task, now: number): Task => {
  if (task.kind !== 'schedule' || !task.enabled || task.nextAt <= now) return task

  if (task.schedule.repeat === 'once') {
    const moment = new Date(task.nextAt)
    const at = moment.getHours() * 60 + moment.getMinutes()

    return { ...task, schedule: { ...task.schedule, date: dayOf(moment), at } }
  }

  const nextAt = afterDue(task, now)

  return { ...task, nextAt, skipAt: task.skipAt === task.nextAt ? nextAt : task.skipAt }
}
