import type { TrackerCard, TrackerBoard } from '@shared/tracker'
import { queuePlan } from '@shared/tracker-queue-plan'

import type { TrackerSending } from '../tracker.types'
import { findNode, queueCardsOf } from '../tracker.utils'

/**
 * Что уйдёт в очередь и подпись над списком - тем же правилом, что у главного процесса
 * (queuePlan, ADR 0230): карточки группы по порядку очереди (без сценария - пометками; в выбранную
 * очередь queueId - без пометок, что уже стояли в ней) или одна карточка. waiting - те, что ждут
 * то, что очередь не сделает раньше них: они остаются на доске.
 */
export const sendingOf = (
  board: TrackerBoard,
  sending: TrackerSending,
  queueId: string | null,
): { cards: TrackerCard[]; waiting: TrackerCard[]; title: string } => {
  const node = findNode(board.projects, sending.kind === 'card' ? sending.cardId : sending.groupId)
  const cardOf = (id: string) => {
    const found = findNode(board.projects, id)

    return found?.kind === 'card' ? found.card : null
  }

  if (sending.kind === 'card') {
    const card = node?.kind === 'card' ? node.card : null
    const plan = queuePlan(card ? [card] : [], queueId, cardOf)

    return { cards: plan.send, waiting: plan.waiting, title: card?.title ?? '' }
  }

  const group = node?.kind === 'group' ? node.group : null
  const plan = queuePlan(group ? queueCardsOf(group, queueId) : [], queueId, cardOf)

  return { cards: plan.send, waiting: plan.waiting, title: group?.title ?? '' }
}
