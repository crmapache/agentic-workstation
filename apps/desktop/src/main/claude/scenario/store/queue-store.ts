import type { Scenario, ScenarioQueued, ScenarioQueueState } from '@shared/claude-scenarios'

import type { LockedFile } from './locked-file'
import type { QueueMove, QueueAhead } from './queue-rules'
import { stepQueue, keepQueued, EMPTY_QUEUE, refusedQueued } from './queue-rules'

const isRaw = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const parseQueue = (value: unknown): ScenarioQueueState | null => {
  if (!isRaw(value)) return null

  const waiting = Array.isArray(value['waiting']) ? value['waiting'].filter(isRaw) : []

  return {
    ...EMPTY_QUEUE,
    ...(value as Partial<ScenarioQueueState>),
    waiting: waiting.map((entry) => ({
      id: '',
      scenarioId: '',
      scope: 'project',
      scenarioName: '',
      inputs: {},
      afterSuccess: true,
      addedAt: 0,
      failure: '',
      ...(entry as Partial<ScenarioQueued>),
    })),
  }
}

/**
 * Очередь проекта на диске (QueueStore в ACC): лежит на машине рядом с часами и прогонами и
 * переживает перезапуск. Каждый шаг - под замком файла: два окна, соврав об успехе захвата,
 * подняли бы два набора агентов в одной рабочей копии.
 */
export class QueueStore {
  constructor(private readonly file: LockedFile) {}

  /** Очередь; null - файл не прочитался (это не «пустая очередь»). */
  stored(): Promise<ScenarioQueueState | null> {
    return this.file.underLock(() => this.read())
  }

  /** Правка под замком; true - записано (или нечего писать). */
  edit(
    change: (queue: ScenarioQueueState) => ScenarioQueueState | Promise<ScenarioQueueState>,
  ): Promise<boolean> {
    return this.file.underLock(async () => {
      const current = await this.read()

      if (!current) return false

      const wanted = await change(current)

      return wanted === current || (await this.write(wanted))
    })
  }

  keepOnly(project: Scenario[] | null, user: Scenario[] | null) {
    return this.file.underLock(async () => {
      const current = await this.read()

      if (!current) return null

      const wanted = keepQueued(current, project, user)

      return wanted === current || !(await this.write(wanted)) ? current : wanted
    })
  }

  /**
   * Взять следующий ход в ФАЙЛЕ до того, как поднят хоть один процесс. Чем стоит прогон
   * впереди - спрашивается под тем же замком, у той очереди, по которой решают.
   */
  claimNext(
    ahead: (queue: ScenarioQueueState) => Promise<QueueAhead>,
    runId: string,
    now: number,
  ): Promise<QueueMove> {
    return this.file.underLock(async (): Promise<QueueMove> => {
      const current = await this.read()

      if (!current) return { kind: 'wait' }

      const move = stepQueue(current, await ahead(current), runId, now)

      if (move.kind === 'wait') return move

      return (await this.write(move.queue)) ? move : { kind: 'wait' }
    })
  }

  /** Запись не завелась - обратно первой, с причиной; очередь встаёт. */
  putBack(entry: ScenarioQueued, why: string): Promise<boolean> {
    return this.edit((queue) => refusedQueued(queue, entry, why))
  }

  private async read(): Promise<ScenarioQueueState | null> {
    const stored = await this.file.read()

    if (stored.kind === 'missing') return EMPTY_QUEUE
    if (stored.kind === 'unreadable') return null

    try {
      return parseQueue(JSON.parse(stored.text) as unknown)
    } catch {
      return null
    }
  }

  private write(queue: ScenarioQueueState): Promise<boolean> {
    return this.file.put(JSON.stringify(queue))
  }
}
