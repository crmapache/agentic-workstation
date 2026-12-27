import type { TrackerCard } from './tracker'
import { isInQueue } from './tracker'
import { canRunClose, subtasksHold } from './tracker-subtasks'

/**
 * Что из карточек уходит в очередь и в каком порядке (ADR 0230) - одно правило у главного процесса
 * и окна отправки. send - по порядку очереди, waiting - остаются ждать на доске.
 */
export type QueuePlan = { send: TrackerCard[]; waiting: TrackerCard[] }

/**
 * Порядок отправки. cards - открытые карточки по порядку доски (группа или одна карточка).
 * Карточка уходит, только если всё, чего она ждёт, ждать уже не надо или очередь сделает это
 * раньше неё: карточка со сценарием той же отправки, поставленная перед ней, или карточка, чей
 * сценарий уже стоит в той очереди, куда шлют (queueId; null - новая). Обстоятельство (ADR 0274)
 * очередь не сделает, и того, чего ждут все оставшиеся подзадачи (ADR 0296), тоже: пока держит оно,
 * карточка ждёт на доске. Пометку (карточку без сценария) очередь проходит, ничего не делая, а
 * карточку, чья подзадача кого-то ждёт, прогон не закроет (canRunClose), - кто ждёт их, ждёт и дальше.
 * Из готовых к отправке первой встаёт самая ранняя по доске: без зависимостей порядок - порядок доски.
 */
export const queuePlan = (cards: readonly TrackerCard[], queueId: string | null): QueuePlan => {
  const left = [...cards]
  const send: TrackerCard[] = []
  // Сценарии этой отправки, которые очередь сделает раньше следующей карточки.
  const ahead = new Set<string>()
  const isReady = (card: TrackerCard) =>
    card.obstacles.every((one) => one.done) &&
    !subtasksHold(card.subtasks) &&
    card.blockers.every(
      (one) => one.done || ahead.has(one.id) || (queueId !== null && one.queueId === queueId),
    )

  for (let index = left.findIndex(isReady); index >= 0; index = left.findIndex(isReady)) {
    const [card] = left.splice(index, 1)

    if (!card) break

    send.push(card)
    if (card.scenario && canRunClose(card.subtasks)) ahead.add(card.id)
  }

  return { send, waiting: left }
}

/**
 * Есть ли куда отправить карточку: в новую очередь или в ту, что сделает всё, чего она ждёт, раньше
 * неё. Меню и окно карточки закрывают отправку этим же правилом: «ждёт» само по себе очередь не
 * запрещает - та, которую ждут, может стоять в очереди прямо сейчас.
 */
export const canSendCard = (card: TrackerCard): boolean =>
  card.scenario !== null &&
  !isInQueue(card.run) &&
  [null, ...card.blockers.map((one) => one.queueId)].some(
    (queueId) => queuePlan([card], queueId).send.length > 0,
  )
