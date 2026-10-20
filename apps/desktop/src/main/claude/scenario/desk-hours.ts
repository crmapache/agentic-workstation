import { randomUUID } from 'node:crypto'

import { answersOf, isRunnable, missingInputs } from '@shared/claude-scenario-rules'
import type { ScenarioHourRequest } from '@shared/claude-scenario-view'
import type { ScenarioCode, ScenarioSchedule } from '@shared/claude-scenarios'
import { SCENARIO_REPEATS } from '@shared/claude-scenarios'

import { launchRun } from './desk-launch'
import type { ScenarioDesk } from './scenario-desk'
import { scopeOf } from './store/scenario-parse'
import { armed, isDue, nextDue, isMissed } from './store/schedule-clock'

/**
 * Отложенные запуски на столе (schedule / tickHours в ACC). Сценарий, который не запускается,
 * на время не ставится вовсе - об этом говорят сразу, пока человек смотрит на экран. Пропущенный
 * час не наверстывается: строка говорит, что он пропущен, и рядом кнопка Run.
 */

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, Math.round(Number.isFinite(value) ? value : min)))

/** Поставить или поправить отложенный запуск - с ответами на вопросы сценария. */
export const scheduleHour = async (
  desk: ScenarioDesk,
  hour: ScenarioHourRequest,
): Promise<ScenarioCode | null> => {
  const scenario = await desk.store.find(hour.scenarioId, scopeOf(hour.scope))

  if (!scenario) return 'scenarioGone'
  if (!isRunnable(scenario)) return 'scenarioBroken'
  if (missingInputs(scenario, hour.inputs).length > 0) return 'scenarioMissingInput'

  const wanted: ScenarioSchedule = {
    id: hour.scheduleId,
    scenarioId: scenario.id,
    scope: scenario.scope,
    at: clamp(hour.at, 0, 24 * 60 - 1),
    repeat: SCENARIO_REPEATS.find((repeat) => repeat === hour.repeat) ?? 'once',
    weekday: clamp(hour.weekday, 1, 7),
    inputs: answersOf(scenario, hour.inputs),
    nextAt: 0,
    lastAt: 0,
    missedAt: 0,
  }
  const stored = await desk.schedules.put({ ...wanted, nextAt: nextDue(wanted, Date.now()) })

  desk.sendView()

  return stored ? null : 'schedulesNotWritten'
}

export const unscheduleHour = async (
  desk: ScenarioDesk,
  scheduleId: string,
): Promise<ScenarioCode | null> => {
  const gone = await desk.schedules.remove(scheduleId)

  desk.sendView()

  return gone ? null : 'schedulesNotWritten'
}

/**
 * Удар часов: созревшие часы занимаются в файле (CAS по сроку) и поднимаются - все, что
 * созрели в одну минуту. Пропущенный - только отмечается. Прогон по этой же записи ещё идёт -
 * это пропуск, а не очередь: ежедневный будильник копил бы по прогону в день.
 */
export const tickHours = async (desk: ScenarioDesk): Promise<void> => {
  const now = Date.now()
  const hours = (await desk.schedules.stored()) ?? []
  let moved = false

  for (const hour of hours) {
    const due = hour.nextAt
    const ripe = isDue(hour, now)

    if (!ripe && !isMissed(hour, now)) continue
    if (!(await desk.schedules.claim(hour.id, due, armed(hour, now)))) continue

    moved = true

    const busy = [...desk.live.values()].some((holder) => holder.engine.run.runFrom === hour.id)
    const refusal = !ripe
      ? 'missed'
      : busy
        ? 'busy'
        : await launchRun(desk, {
            id: hour.scenarioId,
            scope: hour.scope,
            inputs: hour.inputs,
            from: hour.id,
            runId: randomUUID().replaceAll('-', '').slice(0, 16),
          })

    await desk.schedules.settle(hour.id, due, now, refusal === null)
  }

  if (moved) desk.sendView()
}
