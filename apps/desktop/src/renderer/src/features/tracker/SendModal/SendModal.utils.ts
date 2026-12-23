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

  if (sending.kind === 'card') {
    const card = node?.kind === 'card' ? node.card : null
    const plan = queuePlan(card ? [card] : [], queueId)

    return { cards: plan.send, waiting: plan.waiting, title: card?.title ?? '' }
  }

  const group = node?.kind === 'group' ? node.group : null
  const plan = queuePlan(group ? queueCardsOf(group, queueId) : [], queueId)

  return { cards: plan.send, waiting: plan.waiting, title: group?.title ?? '' }
}

/**
 * Очередь, на которой окно открывается: новая (null), а если в ней запускать нечего - первая
 * открытая, где есть что. Так ждущая сразу целится в очередь, где стоит та, кого она ждёт, а не
 * встречает человека погашенной кнопкой.
 */
export const startQueueOf = (
  board: TrackerBoard,
  sending: TrackerSending,
  queueIds: readonly string[],
): string | null =>
  [null, ...queueIds].find((queueId) =>
    sendingOf(board, sending, queueId).cards.some((card) => card.scenario),
  ) ?? null
