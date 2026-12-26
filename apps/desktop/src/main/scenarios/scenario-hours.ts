import { isProviderId } from '@shared/providers'
import { nextHourDue } from '@shared/scenario-clock'
import type { ScenarioStartOutcome } from '@shared/scenario-queues'
import { answersOf, isRunnable, missingInputs } from '@shared/scenario-rules'
import type { ScenarioHourRequest } from '@shared/scenario-view'
import type { ScenarioCode, ScenarioSchedule } from '@shared/scenarios'
import { SCENARIO_REPEATS } from '@shared/scenarios'

import { settledTimeZone } from '../time-zone/settled-zone'
import type { QueueRunner } from './queue-runner'
import type { RunDesk } from './run-desk'
import { scopeOf } from './store/scenario-parse'
import { armed, isDue, isMissed } from './store/schedule-clock'

/**
 * Отложенные запуски (schedule / tickHours в ACC). Сценарий, который не запускается, на время
 * не ставится вовсе - об этом говорят сразу, пока человек смотрит на экран. Пропущенный час
 * не наверстывается. Созревший час поднимает новую очередь: в девять утра выбрать, в какую
 * очередь встать, некому, а у новой - свои worktree и провайдер, сохранённые в записи часа.
 */

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, Math.round(Number.isFinite(value) ? value : min)))

export const scheduleHour = async (
  desk: RunDesk,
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
    worktree: hour.worktree,
    provider: isProviderId(hour.provider) ? hour.provider : 'claude',
  }
  const zone = settledTimeZone()
  const nextAt = nextHourDue(wanted, Date.now())
  const stored = await desk.schedules.put({ ...wanted, nextAt, zone })

  return stored ? null : 'schedulesNotWritten'
}

export const unscheduleHour = async (
  desk: RunDesk,
  scheduleId: string,
): Promise<ScenarioCode | null> =>
  (await desk.schedules.remove(scheduleId)) ? null : 'schedulesNotWritten'

/**
 * «Run now» у часа (ADR 0209): прогон этого часа сейчас - те же ответы, worktree и провайдер, со
 * ссылкой на час, как у сработавшего, так что плановый удар того же часа, пока прогон идёт, второй
 * не поднимет. Итог - ranByHand. Час не занимается и папка не проверяется: ручной запуск ждёт папку
 * в очереди (ADR 0128), а срок часа остаётся своим.
 */
export const runHourNow = async (
  desk: RunDesk,
  runner: QueueRunner,
  scheduleId: string,
): Promise<ScenarioStartOutcome> => {
  const hour = (await desk.schedules.stored())?.find((one) => one.id === scheduleId)

  if (!hour) return { ok: false, code: 'scheduleGone' }

  const started = await runner.start(
    {
      projectPath: desk.host.projectPath,
      scenarioId: hour.scenarioId,
      scope: hour.scope,
      inputs: hour.inputs,
      provider: hour.provider,
      target: { kind: 'new', worktree: hour.worktree },
    },
    hour.id,
  )

  if (started.ok) await desk.schedules.ranByHand(hour.id, Date.now())

  return started
}

/**
 * Удар часов: созревшие часы занимаются в файле (CAS по сроку) и поднимаются. Пропущенный -
 * только отмечается. Прогон по этой же записи ещё идёт - это пропуск, а не вторая очередь:
 * ежедневный будильник копил бы по очереди в день. true - что-то поменялось.
 */
export const tickHours = async (desk: RunDesk, runner: QueueRunner): Promise<boolean> => {
  const now = Date.now()
  const zone = settledTimeZone()
  let hours = (await desk.schedules.stored()) ?? []
  let moved = false

  // Компьютер в другом поясе, чем при расчёте сроков: сначала сроки, потом проверка (ADR 0293).
  if (hours.some((hour) => hour.zone !== zone)) {
    moved = hours.some((hour) => hour.zone)
    hours = (await desk.schedules.inZone(zone, now)) ?? []
  }

  for (const hour of hours) {
    const due = hour.nextAt
    const ripe = isDue(hour, now)

    if (!ripe && !isMissed(hour, now)) continue
    if (!(await desk.schedules.claim(hour.id, due, armed(hour, now)))) continue

    moved = true

    // Тот же час ещё идёт - пропуск. Час без worktree, а папку проекта держит или ждёт другая
    // очередь, - тоже пропуск, а не ожидание (ADR 0128): пропущенный час не наверстывается, и
    // ежедневный будильник не копит очередей за долгой работой и не стартует днём невпопад.
    const busy =
      [...desk.live.values()].some((holder) => holder.engine.run.runFrom === hour.id) ||
      (!hour.worktree && !runner.folderFree(desk.host.projectPath))
    const started =
      ripe && !busy
        ? await runner.start(
            {
              projectPath: desk.host.projectPath,
              scenarioId: hour.scenarioId,
              scope: hour.scope,
              inputs: hour.inputs,
              provider: hour.provider,
              target: { kind: 'new', worktree: hour.worktree },
            },
            hour.id,
          )
        : null
    const refused = started?.ok ? runner.refusalOf(started.queueId, started.itemId) : null

    // Сценарий не стартовал (нет CLI) - час не сработал, а его пустая очередь и
    // worktree не копятся по одной на каждое утро.
    if (started?.ok && refused) await runner.act(started.queueId, { kind: 'close' })

    await desk.schedules.settle(hour.id, due, now, started?.ok === true && !refused)
  }

  return moved
}
