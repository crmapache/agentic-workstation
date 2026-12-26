import { nextHourDue } from '@shared/scenario-clock'
import type { Scenario, ScenarioSchedule } from '@shared/scenarios'
import { MINUTE_MS } from '@shared/time-units'

/**
 * Часы отложенных запусков (ScheduleClock и Schedules в ACC): когда следующий срок, созрел ли
 * час, пропущен ли. Пропущенное не наверстывается никогда: круг работ, поднятый через шесть
 * часов после своего часа только потому, что кто-то открыл IDE, - сюрприз, которого не просили.
 */

/** Несколько минут опоздания - это разбуженный ноутбук, а не пропущенная ночь. */
export const GRACE_MS = 5 * MINUTE_MS

/** Созрел: срок прошёл, но не дальше запаса. */
export const isDue = (schedule: ScenarioSchedule, now: number): boolean =>
  schedule.nextAt > 0 && schedule.nextAt <= now && schedule.nextAt >= now - GRACE_MS

/** Пропущен: срок прошёл давно (IDE была закрыта, машина спала). */
export const isMissed = (schedule: ScenarioSchedule, now: number): boolean =>
  schedule.nextAt > 0 && schedule.nextAt < now - GRACE_MS

/** Час взят: разовый теряет срок, повторный получает следующий. Это и есть претензия на час. */
export const armed = (schedule: ScenarioSchedule, firedAt: number): ScenarioSchedule =>
  schedule.repeat === 'once'
    ? { ...schedule, nextAt: 0 }
    : { ...schedule, nextAt: nextHourDue(schedule, Math.max(firedAt, schedule.nextAt)) }

/**
 * Итог часа: сработавший разовый удаляется (null), отказ остаётся с отметкой о пропуске;
 * первый сработавший час снимает отметку.
 */
export const settled = (
  schedule: ScenarioSchedule,
  due: number,
  firedAt: number,
  ran: boolean,
): ScenarioSchedule | null => {
  if (ran && schedule.repeat === 'once') return null

  return { ...schedule, lastAt: ran ? firedAt : schedule.lastAt, missedAt: ran ? 0 : due }
}

/** Новая запись (свой id) или правка существующей по id. */
export const putSchedule = (
  list: ScenarioSchedule[],
  schedule: ScenarioSchedule,
  freshId: () => string,
): ScenarioSchedule[] => {
  const at = schedule.id ? list.findIndex((one) => one.id === schedule.id) : -1

  if (at < 0) return [...list, { ...schedule, id: freshId() }]

  return list.map((one, index) => (index === at ? schedule : one))
}

/**
 * Занять час, если срок всё ещё тот, что видели (CAS по nextAt): десять взглядов часов за
 * пять минут запаса подняли бы десять прогонов.
 */
export const claimHour = (
  list: ScenarioSchedule[],
  id: string,
  expected: number,
  next: ScenarioSchedule,
): ScenarioSchedule[] | null => {
  const at = list.findIndex((one) => one.id === id)

  if (at < 0 || list[at]?.nextAt !== expected) return null

  return list.map((one, index) => (index === at ? { ...one, nextAt: next.nextAt } : one))
}

/**
 * «Run now» - прогон этого часа (ADR 0209): пропущенный разовый (срока нет, отметка пропуска есть)
 * своё отслужил и уходит (null); у остальных пропуск наверстан - отметка снимается. Срок не
 * трогается: будущий час сработает в своё время, а занять его - сдвинуть следующий запуск.
 */
export const ranByHand = (schedule: ScenarioSchedule, firedAt: number): ScenarioSchedule | null =>
  schedule.repeat === 'once' && schedule.nextAt <= 0
    ? null
    : { ...schedule, lastAt: firedAt, missedAt: 0 }

/** Итог «Run now» - накладыванием на перечитанную запись, как settleHour. */
export const runHourByHand = (
  list: ScenarioSchedule[],
  id: string,
  firedAt: number,
): ScenarioSchedule[] =>
  list.flatMap((one) => {
    if (one.id !== id) return [one]

    const result = ranByHand(one, firedAt)

    return result ? [result] : []
  })

/** Итог - накладыванием на перечитанную запись: человек мог поменять время, пока шёл запуск. */
export const settleHour = (
  list: ScenarioSchedule[],
  id: string,
  due: number,
  firedAt: number,
  ran: boolean,
): ScenarioSchedule[] =>
  list.flatMap((one) => {
    if (one.id !== id) return [one]

    const result = settled(one, due, firedAt, ran)

    return result ? [result] : []
  })

/** Часы удалённых сценариев уходят, полка идёт за сценарием; нечитаемая полка не стирает часы. */
export const keepSchedules = (
  list: ScenarioSchedule[],
  project: Scenario[] | null,
  user: Scenario[] | null,
): ScenarioSchedule[] => {
  const seen = [...(project ?? []), ...(user ?? [])]

  return list.flatMap((schedule) => {
    const found = seen.filter((scenario) => scenario.id === schedule.scenarioId)

    if (found.length === 1 && found[0] && found[0].scope !== schedule.scope) {
      return [{ ...schedule, scope: found[0].scope }]
    }

    if (found.length > 0 || project === null || user === null) return [schedule]

    return []
  })
}

/**
 * Час после смены пояса компьютера (ADR 0293), как у заданий (`inNewZone`): ритм - по новым местным
 * часам, разовый остаётся своим моментом, а его час пишется по-новому. Пришедший срок не трогается.
 * Записи без пояса старше этого правила: их срок верен, пояс только отмечается.
 */
export const hourInZone = (
  schedule: ScenarioSchedule,
  zone: string,
  now: number,
): ScenarioSchedule => {
  if (schedule.zone === zone) return schedule
  if (!schedule.zone || schedule.nextAt <= now) return { ...schedule, zone }

  if (schedule.repeat === 'once') {
    const moment = new Date(schedule.nextAt)

    return { ...schedule, zone, at: moment.getHours() * 60 + moment.getMinutes() }
  }

  return { ...schedule, zone, nextAt: nextHourDue(schedule, now) }
}
