import { cardRuns, answersOf, isRunnable, missingInputs } from '@shared/claude-scenario-rules'
import type { ScenarioRun } from '@shared/claude-scenario-runs'
import { isRunFinished } from '@shared/claude-scenario-runs'
import type { ScenarioCode, ScenarioScope } from '@shared/claude-scenarios'

import { stepQueue } from './desk-queue'
import type { ScenarioDesk } from './scenario-desk'
import { carryOnPoint } from './engine/run-steps'
import { ScenarioEngine } from './engine/scenario-engine'

/** Что поднять: сценарий с полки, ответы, откуда (расписание) и id прогона - выданный заранее. */
export type LaunchRequest = {
  id: string
  scope: ScenarioScope
  inputs: Record<string, string>
  from: string
  runId: string
}

/**
 * Поднять прогон - одним кодом для кнопки, очереди и часов (launch в ACC): две копии записи и
 * движка - это две копии того единственного, в чём нельзя ошибиться дважды. Запуск отклоняется
 * до подъёма процесса: сломанный сценарий, пустой обязательный ответ, нет CLI, нет доверия.
 */
export const launchRun = async (
  desk: ScenarioDesk,
  request: LaunchRequest,
): Promise<ScenarioCode | null> => {
  if (desk.isClosing) return 'runBusy'

  const scenario = await desk.store.find(request.id, request.scope)

  if (!scenario) return 'scenarioGone'
  if (!isRunnable(scenario)) return 'scenarioBroken'
  if (missingInputs(scenario, request.inputs).length > 0) return 'scenarioMissingInput'

  const prepared = await desk.prepare()

  if (prepared) return prepared

  const record: ScenarioRun = {
    id: request.runId,
    scenarioId: scenario.id,
    scenarioName: scenario.name,
    scope: scenario.scope,
    snapshot: scenario,
    startedAt: Date.now(),
    finishedAt: 0,
    state: 'starting',
    runFrom: request.from,
    inputs: answersOf(scenario, request.inputs),
    total: cardRuns(scenario),
    headConversationId: '',
    steps: [],
    notes: [],
    question: null,
    failure: '',
    error: '',
    cost: 0,
    tokens: 0,
    idle: 0,
    rested: 0,
    restingSince: 0,
    writtenAt: 0,
    starred: false,
    answering: false,
    limit: null,
  }
  const engine = new ScenarioEngine(
    record,
    desk.host.accounts.current(),
    desk.engineHost(record.id),
  )

  // Место взято до единого процесса: движок ничего не поднимает до begin().
  desk.claim(record.id, engine)
  await desk.keep(record.id, record)
  desk.sendLive()

  try {
    engine.begin()
  } catch (error) {
    console.warn('[scenarios] прогон не начался:', error)
    engine.abandon()
    await desk.keep(record.id, {
      ...record,
      state: 'failed',
      failure: 'crashed',
      finishedAt: Date.now(),
    })
    desk.release(record.id)
    desk.sendLive()
  }

  desk.sendView()

  return null
}

/**
 * Подхватить остановленный или упавший прогон с места: тот же id, та же вкладка, та же
 * запись. Очередь, вставшая на этом прогоне, снимает стоп сама - шаг делается сразу.
 */
export const carryOnRun = async (
  desk: ScenarioDesk,
  runId: string,
): Promise<ScenarioCode | null> => {
  if (desk.live.has(runId)) return 'runBusy'

  const record = await desk.runs.read(runId)

  if (!record) return 'runGone'
  if (!isRunFinished(record.state)) return 'runBusy'
  if (!carryOnPoint(record)) return 'runNotResumable'

  const prepared = await desk.prepare()

  if (prepared) return prepared

  const engine = new ScenarioEngine(record, desk.host.accounts.current(), desk.engineHost(runId))

  desk.claim(runId, engine)
  desk.sendLive()

  try {
    engine.carryOn()
  } catch (error) {
    console.warn('[scenarios] прогон не подхватился:', error)
    engine.abandon()
    await desk.keep(runId, {
      ...record,
      state: 'failed',
      failure: 'crashed',
      finishedAt: Date.now(),
    })
    desk.release(runId)
    desk.sendLive()
  }

  // Сразу на диск: список читается с диска и иначе записал бы идущий прогон в прошлые.
  if (desk.live.has(runId)) await desk.keep(runId, engine.run)

  desk.sendView()
  await stepQueue(desk)

  return null
}
