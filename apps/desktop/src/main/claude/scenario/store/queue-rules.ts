import type { Scenario, ScenarioQueued, ScenarioQueueState } from '@shared/claude-scenarios'

/**
 * Очередь проекта - арифметикой (QueueRules в ACC): одна на проект, по одному прогону за раз,
 * ничего не стартует, пока не кончился предыдущий. Провал останавливает очередь, а не
 * пропускает запись: человек решает - «продолжить» или «очистить».
 */

/** Запись прогона, которой нет на диске, - через минуту уже провал, а не «ещё не записалась». */
export const SETTLING_MS = 60_000

export const EMPTY_QUEUE: ScenarioQueueState = {
  waiting: [],
  runId: '',
  runName: '',
  raisedAt: 0,
  held: false,
  heldWhy: '',
  heldName: '',
}

/** Чем стоит прогон, за которым очередь: нет его, кончился (state), идёт или не известно. */
export type QueueOutcome = 'none' | 'going' | 'unknown' | 'done' | 'failed' | 'stopped'

export type QueueGoing = { id: string; name: string; startedAt: number }

/** Что очередь знает впереди себя: исход своего прогона и идущие рядом. */
export type QueueAhead = { outcome: QueueOutcome; going: QueueGoing[] }

export type QueueMove =
  | { kind: 'wait' }
  | { kind: 'start'; entry: ScenarioQueued; queue: ScenarioQueueState }
  | { kind: 'hold'; queue: ScenarioQueueState }
  | { kind: 'follow'; queue: ScenarioQueueState }

/** Стоит ли очередь за своим прогоном: идёт или только что поднят и ещё не записан. */
const behind = (queue: ScenarioQueueState, outcome: QueueOutcome, now: number): boolean =>
  outcome !== 'going' && !(outcome === 'unknown' && now - queue.raisedAt < SETTLING_MS)

/** «Продолжить»: забыть прогон, на котором встали, а не только флаг - иначе встанет снова. */
export const letGo = (queue: ScenarioQueueState): ScenarioQueueState => ({
  ...queue,
  held: false,
  heldWhy: '',
  heldName: '',
  runId: '',
  runName: '',
  raisedAt: 0,
  waiting: queue.waiting.map((entry, at) => (at === 0 ? { ...entry, failure: '' } : entry)),
})

export const clearQueue = (queue: ScenarioQueueState): ScenarioQueueState => ({
  ...queue,
  waiting: [],
  held: false,
  heldWhy: '',
  heldName: '',
})

/**
 * Поставить запись. В пустую очередь, чей прогон уже кончился, - заново: конец прогона -
 * основание только для тех, кто за ним стоял.
 */
export const putInQueue = (
  queue: ScenarioQueueState,
  entry: ScenarioQueued,
  outcome: QueueOutcome,
  now: number,
): ScenarioQueueState => {
  const base = queue.waiting.length === 0 && behind(queue, outcome, now) ? letGo(queue) : queue

  return { ...base, waiting: [...base.waiting, entry] }
}

/** Снять запись; последняя уносит с собой стоп, как «Empty the queue». */
export const removeQueued = (queue: ScenarioQueueState, id: string): ScenarioQueueState => {
  const waiting = queue.waiting.filter((entry) => entry.id !== id)

  if (waiting.length === queue.waiting.length) return queue

  return waiting.length === 0 ? clearQueue({ ...queue, waiting }) : { ...queue, waiting }
}

/** Сдвинуть запись на by мест - по id: два окна и телефон рисуют этот список. */
export const moveQueued = (
  queue: ScenarioQueueState,
  id: string,
  by: number,
): ScenarioQueueState => {
  const at = queue.waiting.findIndex((entry) => entry.id === id)
  const to = at + by

  if (at < 0 || by === 0 || to < 0 || to >= queue.waiting.length) return queue

  const waiting = [...queue.waiting]
  const [moved] = waiting.splice(at, 1)

  if (moved) waiting.splice(to, 0, moved)

  return { ...queue, waiting }
}

export const queueMode = (
  queue: ScenarioQueueState,
  id: string,
  afterSuccess: boolean,
): ScenarioQueueState => ({
  ...queue,
  waiting: queue.waiting.map((entry) => (entry.id === id ? { ...entry, afterSuccess } : entry)),
})

/**
 * Следующий шаг очереди. Встала - ждёт, пока прогон, на котором встали, не пойдёт снова
 * (подхват снимает стоп сам). Свой прогон кончился плохо, а запись ждёт успеха - стоп. В
 * рабочей копии идёт чужой прогон - очередь встаёт за самым новым из них. Иначе - старт.
 */
export const stepQueue = (
  queue: ScenarioQueueState,
  ahead: QueueAhead,
  runId: string,
  now: number,
): QueueMove => {
  if (queue.held) {
    if (ahead.outcome !== 'going') return { kind: 'wait' }

    return { kind: 'follow', queue: { ...queue, held: false, heldWhy: '', heldName: '' } }
  }

  if (!behind(queue, ahead.outcome, now)) return { kind: 'wait' }

  const next = queue.waiting[0]

  if (!next) return { kind: 'wait' }

  const clean = ahead.outcome === 'done' || ahead.outcome === 'none'

  if (!clean && next.afterSuccess) {
    return {
      kind: 'hold',
      queue: { ...queue, held: true, heldWhy: ahead.outcome, heldName: queue.runName },
    }
  }

  const beside = ahead.going
    .filter((going) => going.id !== queue.runId)
    .sort((left, right) => right.startedAt - left.startedAt)[0]

  if (beside) {
    return {
      kind: 'follow',
      queue: { ...queue, runId: beside.id, runName: beside.name, raisedAt: now },
    }
  }

  return {
    kind: 'start',
    entry: next,
    queue: {
      ...queue,
      waiting: queue.waiting.slice(1),
      runId,
      runName: next.scenarioName,
      raisedAt: now,
    },
  }
}

/** Запись не завелась: обратно первой, с причиной, и очередь стоит. */
export const refusedQueued = (
  queue: ScenarioQueueState,
  entry: ScenarioQueued,
  why: string,
): ScenarioQueueState => ({
  ...queue,
  waiting: [{ ...entry, failure: why }, ...queue.waiting.filter((one) => one.id !== entry.id)],
  runId: '',
  runName: '',
  raisedAt: 0,
  held: true,
  heldWhy: why,
  heldName: entry.scenarioName,
})

/**
 * Записи удалённых сценариев уходят, полка идёт за сценарием. Полка не прочиталась (null) -
 * не повод выбрасывать: «нет ответа» и «сценариев нет» - разные вещи.
 */
export const keepQueued = (
  queue: ScenarioQueueState,
  project: Scenario[] | null,
  user: Scenario[] | null,
): ScenarioQueueState => {
  const seen = [...(project ?? []), ...(user ?? [])]
  const waiting = queue.waiting.flatMap((entry) => {
    const found = seen.filter((scenario) => scenario.id === entry.scenarioId)

    if (found.length === 1 && found[0] && found[0].scope !== entry.scope) {
      return [{ ...entry, scope: found[0].scope }]
    }
    if (found.length > 0 || project === null || user === null) return [entry]

    return []
  })

  return waiting.length === queue.waiting.length &&
    waiting.every((entry, at) => entry === queue.waiting[at])
    ? queue
    : { ...queue, waiting }
}
