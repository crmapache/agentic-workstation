import type { TrackerCard } from './tracker'
import { isInQueue } from './tracker'

/**
 * Что из карточек уходит в очередь и в каком порядке (ADR 0230) - одно правило у главного процесса
 * и окна отправки. send - по порядку очереди, waiting - остаются ждать на доске.
 */
export type QueuePlan = { send: TrackerCard[]; waiting: TrackerCard[] }

/**
 * Порядок отправки. cards - открытые карточки по порядку доски (группа или одна карточка).
 * Карточка уходит, только если всё, чего она ждёт, ждать уже не надо или очередь сделает это
 * раньше неё: карточка со сценарием той же отправки, поставленная перед ней, или карточка со
 * сценарием, которая уже стоит в той очереди, куда шлют (queueId). Обстоятельство (ADR 0274) очередь
 * не сделает: пока оно держит, карточка ждёт на доске. Пометку (карточку без
 * сценария) очередь проходит, ничего не делая, - кто ждёт её, ждёт и дальше. Из готовых к отправке
 * первой встаёт самая ранняя по доске: без зависимостей порядок - порядок доски. cardOf - любая
 * карточка доски по id (той, что уже в очереди, среди cards нет).
 */
export const queuePlan = (
  cards: readonly TrackerCard[],
  queueId: string | null,
  cardOf: (id: string) => TrackerCard | null,
): QueuePlan => {
  const left = [...cards]
  const send: TrackerCard[] = []
  // Что очередь сделает раньше следующей карточки: сценарии этой отправки и уже стоящие в ней.
  const ahead = new Set<string>()
  const queuedThere = (id: string) => {
    const card = cardOf(id)

    return (
      queueId !== null &&
      card !== null &&
      card.scenario !== null &&
      isInQueue(card.run) &&
      card.run?.queueId === queueId
    )
  }
  const isReady = (card: TrackerCard) =>
    card.obstacles.every((one) => one.done) &&
    card.blockers.every((one) => one.done || ahead.has(one.id) || queuedThere(one.id))

  for (let index = left.findIndex(isReady); index >= 0; index = left.findIndex(isReady)) {
    const [card] = left.splice(index, 1)

    if (!card) break

    send.push(card)
    if (card.scenario) ahead.add(card.id)
  }

  return { send, waiting: left }
}
