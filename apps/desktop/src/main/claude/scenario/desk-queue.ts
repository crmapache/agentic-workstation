import { randomUUID } from 'node:crypto'

import { answersOf, isRunnable, missingInputs } from '@shared/claude-scenario-rules'
import { isRunFinished } from '@shared/claude-scenario-runs'
import type { ScenarioQueueAction } from '@shared/claude-scenario-view'
import type { ScenarioCode, ScenarioScope, ScenarioQueueState } from '@shared/claude-scenarios'

import { launchRun } from './desk-launch'
import type { ScenarioDesk } from './scenario-desk'
import type { QueueAhead, QueueGoing, QueueOutcome } from './store/queue-rules'
import {
  letGo,
  queueMode,
  clearQueue,
  moveQueued,
  putInQueue,
  removeQueued,
} from './store/queue-rules'
import { freshId } from './store/scenario-parse'

/**
 * Очередь проекта на столе (stepQueue / enqueue в ACC): ход берётся в файле до подъёма
 * процессов, двигается на конце прогона, на постановке и на «продолжить»; тик часов - страховка.
 */

/** Чем стоит прогон, за которым очередь: идёт, кончился как, или его нет на диске. */
const outcomeOf = async (desk: ScenarioDesk, queue: ScenarioQueueState): Promise<QueueOutcome> => {
  if (!queue.runId) return 'none'
  if (desk.live.has(queue.runId)) return 'going'

  const record = await desk.runs.read(queue.runId)

  if (!record) return 'unknown'

  return isRunFinished(record.state) ? (record.state as QueueOutcome) : 'going'
}

/** Идущие рядом прогоны проекта - свои в памяти, а нет их - с диска (другая IDE). */
const goingBeside = async (desk: ScenarioDesk, except: string): Promise<QueueGoing[]> => {
  const here = [...desk.live.values()]
    .map((holder) => holder.engine.run)
    .filter((run) => run.id !== except)

  if (here.length > 0) {
    return here.map((run) => ({ id: run.id, name: run.scenarioName, startedAt: run.startedAt }))
  }

  return (await desk.runs.summaries())
    .filter((run) => run.id !== except && !isRunFinished(run.state))
    .map((run) => ({ id: run.id, name: run.scenarioName, startedAt: run.startedAt }))
}

const aheadOf = async (desk: ScenarioDesk, queue: ScenarioQueueState): Promise<QueueAhead> => {
  const outcome = await outcomeOf(desk, queue)
  const asked = !queue.held && queue.waiting.length > 0 && outcome !== 'going'

  return { outcome, going: asked ? await goingBeside(desk, queue.runId) : [] }
}

/** Шаг очереди: подождать, встать за чужим прогоном, встать на провале или поднять запись. */
export const stepQueue = async (desk: ScenarioDesk): Promise<void> => {
  const runId = randomUUID().replaceAll('-', '').slice(0, 16)
  const move = await desk.queue
    .claimNext((queue) => aheadOf(desk, queue), runId, Date.now())
    .catch((error: unknown) => {
      console.warn('[scenarios] очередь споткнулась:', error)

      return { kind: 'wait' as const }
    })

  if (move.kind === 'wait') return

  desk.sendView()

  if (move.kind === 'hold') {
    return desk.host.notify(
      'Scenario queue',
      `Stopped: ${move.queue.heldName} did not finish. Nothing after it will start.`,
    )
  }

  if (move.kind === 'follow') return

  const { entry } = move
  const refusal = await launchRun(desk, {
    id: entry.scenarioId,
    scope: entry.scope,
    inputs: entry.inputs,
    from: '',
    runId,
  })

  // Не завелась - обратно первой, с причиной, и очередь стоит: выброшенная, она просто не случилась бы.
  if (refusal) {
    await desk.queue.putBack(entry, refusal)
    desk.sendView()
    desk.host.notify(
      'Scenario queue',
      `Stopped: ${entry.scenarioName} would not start. It is still first in line.`,
    )
  }
}

/** Поставить в очередь; пустая очередь над свободной рабочей копией поднимается сразу. */
export const enqueue = async (
  desk: ScenarioDesk,
  request: {
    id: string
    scope: ScenarioScope
    inputs: Record<string, string>
    afterSuccess: boolean
  },
): Promise<ScenarioCode | null> => {
  const scenario = await desk.store.find(request.id, request.scope)

  if (!scenario) return 'scenarioGone'
  if (!isRunnable(scenario)) return 'scenarioBroken'
  if (missingInputs(scenario, request.inputs).length > 0) return 'scenarioMissingInput'

  const entry = {
    id: freshId(),
    scenarioId: scenario.id,
    scope: scenario.scope,
    scenarioName: scenario.name,
    inputs: answersOf(scenario, request.inputs),
    afterSuccess: request.afterSuccess,
    addedAt: Date.now(),
    failure: '',
  }
  // Как стоит прогон очереди - спрашивается под замком, у той очереди, на которую ставят.
  const written = await desk.queue.edit(async (queue) =>
    putInQueue(queue, entry, await outcomeOf(desk, queue), Date.now()),
  )

  desk.sendView()

  if (!written) return 'queueNotWritten'

  await stepQueue(desk)

  return null
}

/** Правка очереди руками: снять, сдвинуть, поменять «после чего», продолжить, очистить. */
export const editQueue = async (
  desk: ScenarioDesk,
  action: ScenarioQueueAction,
): Promise<ScenarioCode | null> => {
  const written = await desk.queue.edit((queue) => {
    switch (action.kind) {
      case 'remove':
        return removeQueued(queue, action.entryId)
      case 'move':
        return moveQueued(queue, action.entryId, action.by)
      case 'mode':
        return queueMode(queue, action.entryId, action.afterSuccess)
      case 'goOn':
        return letGo(queue)
      case 'clear':
        return clearQueue(queue)
    }
  })

  desk.sendView()

  if (!written) return 'queueNotWritten'
  if (action.kind === 'goOn') await stepQueue(desk)

  return null
}
