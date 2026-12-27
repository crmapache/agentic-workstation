import type {
  QueueItem,
  QueueAction,
  QueueTarget,
  QueueItemText,
  ScenarioQueue,
  ScenarioStartOutcome,
  ScenarioStartRequest,
  QueuePlaceholderRequest,
} from '@shared/scenario-queues'
import type { Scenario } from '@shared/scenarios'

import { removeItem, retextItem } from '../scenarios/queues/queue-rules'
import { scopeOf } from '../scenarios/store/scenario-parse'

/**
 * Подставные сценарии для проверок трекера: полка в памяти, очереди растут от start и пометок,
 * состояние элементов правит сама проверка.
 */

export const scenario = (id: string, inputs: string[], required = true): Scenario =>
  ({
    version: 1,
    id,
    name: id,
    createdAt: 0,
    updatedAt: 0,
    scope: 'project',
    inputs: inputs.map((name, index) => ({
      id: `i${index}`,
      name,
      label: name,
      placeholder: '',
      required,
    })),
    head: { provider: 'claude', briefing: '', model: '', effort: '' },
    stages: [
      {
        id: 's1',
        title: 'Stage',
        repeat: 1,
        untilDone: false,
        cards: [
          {
            id: 'c1',
            title: 'Card',
            prompt: inputs.map((name) => `{{${name}}}`).join(' ') || 'go',
            slots: [],
            dod: '',
            after: '',
          },
        ],
      },
    ],
  }) as unknown as Scenario

/** Сценарии в памяти: очереди растут от start, состояние элементов правит проверка. */
export const scenariosFake = (shelf: Scenario[]) => {
  const queues: ScenarioQueue[] = []
  const started: ScenarioStartRequest[] = []
  const actions: QueueAction[] = []
  const fetched: string[] = []
  const placeholders: QueuePlaceholderRequest[] = []
  const retexts: ({ itemId: string } & QueueItemText)[] = []
  let next = 0
  const place = (
    target: QueueTarget,
    fields: Partial<QueueItem>,
  ): Promise<ScenarioStartOutcome> => {
    next += 1

    const item = { id: `item-${next}`, state: 'waiting', ...fields } as QueueItem

    if (target.kind === 'queue') {
      const { queueId } = target

      queues.find((queue) => queue.id === queueId)?.items.push(item)

      return Promise.resolve({ ok: true, queueId, itemId: item.id })
    }

    queues.push({ id: `queue-${next}`, items: [item], closedAt: 0 } as ScenarioQueue)

    return Promise.resolve({ ok: true, queueId: `queue-${next}`, itemId: item.id })
  }

  return {
    queues,
    started,
    placeholders,
    retexts,
    actions,
    fetched,
    port: {
      fetch: (_path: string, id: string) => {
        fetched.push(id)

        return Promise.resolve(shelf.find((one) => one.id === id) ?? null)
      },
      start: (request: ScenarioStartRequest) => {
        started.push(request)

        return place(request.target, {
          scenarioId: request.scenarioId,
          scope: scopeOf(request.scope),
          inputs: request.inputs,
        })
      },
      placeholder: (request: QueuePlaceholderRequest) => {
        placeholders.push(request)

        return place(request.target, { placeholder: true, scenarioName: request.title })
      },
      act: (queueId: string, action: QueueAction) => {
        actions.push(action)

        const queue = queues.find((one) => one.id === queueId)

        if (queue && action.kind === 'remove') queue.items = removeItem(queue, action.itemId).items

        return Promise.resolve(null)
      },
      queues: () => queues,
      // Правилом исполнителя очередей; элемент меняется на месте - проверки держат его ссылкой.
      retext: (queueId: string, itemId: string, text: QueueItemText) => {
        const queue = queues.find((one) => one.id === queueId)
        const item = queue?.items.find((one) => one.id === itemId)
        const changed = queue && retextItem(queue, itemId, text)

        if (!item || !changed) return Promise.resolve(false)

        retexts.push({ itemId, ...text })
        Object.assign(
          item,
          changed.items.find((one) => one.id === itemId),
        )

        return Promise.resolve(true)
      },
    },
  }
}
