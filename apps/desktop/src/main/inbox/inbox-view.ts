import type { InboxItem } from '@shared/inbox'
import { localIso } from '@shared/local-time'
import { noticeFacts } from '@shared/notice-facts'
import type { NoticeProject } from '@shared/notice-facts'
import { noticeLink, NOTICE_DATA_NOTE } from '@shared/notice-link'
import { cardLink, TRACKER_CARD_LINK } from '@shared/tracker-link'

/**
 * Уведомление для модели по ссылке (get_notification, ADR 0256): то же, что в чипе, но свежее, и
 * куда идти дальше - прогон, разговор, карточки.
 */

const CARD_LINKS = new RegExp(`${TRACKER_CARD_LINK}[\\w-]+`, 'g')

/** Карточки трекера уведомления: цели кнопок open и run и ссылки в тексте - каждая один раз. */
export const cardsOf = (item: InboxItem): string[] => {
  const pressed = item.actions.flatMap((action) =>
    action.run?.kind === 'card' ? [cardLink(action.run.cardId)] : [],
  )
  const opened = item.actions
    .filter((action) => action.kind === 'open')
    .map((action) => action.value)
  const named = [...opened, item.title, item.body].flatMap((text) => text.match(CARD_LINKS) ?? [])

  return [...new Set([...pressed, ...named])]
}

/** Откуда пришло - теми id, которые берут инструменты IDE. Прогона может не быть: проверка упала. */
export const originView = ({ origin }: InboxItem) => {
  if (origin.kind === 'task') {
    return {
      taskId: origin.taskId,
      ...(origin.runId && { runId: origin.runId, readWith: 'get_task_run' }),
    }
  }

  if (origin.kind === 'chat') {
    return {
      conversationId: origin.conversationId,
      ...(origin.sessionId && { sessionId: origin.sessionId }),
      provider: origin.provider,
      readWith: 'read_conversation',
    }
  }

  return null
}

export const noticeView = (item: InboxItem, project: NoticeProject | null) => {
  const origin = originView(item)
  const cards = cardsOf(item)

  return {
    note: NOTICE_DATA_NOTE,
    id: item.id,
    link: noticeLink(item.id),
    ...noticeFacts(item, project),
    ...(origin && { origin }),
    ...(item.progress && {
      startedByButton: {
        state: item.progress.state,
        ...(item.progress.runId && { runId: item.progress.runId }),
        at: localIso(item.progress.at),
      },
    }),
    ...(cards.length > 0 && { trackerCards: cards }),
  }
}
