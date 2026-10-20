import type { PushReason } from '../bridge/conversation-diff'

/**
 * Заголовок пуша - словами телефона (PushWords в ACC, интерфейс IDE английский).
 * Решает, звать ли, IDE, а не телефон: телефон спит - в этом весь смысл пуша, а текст
 * запечатан здесь, и релей не знает, что случилось.
 */
export const pushTitle = (reason: PushReason, project: string, target: string): string => {
  switch (reason) {
    case 'permission':
      return target ? `Permission: ${target}` : 'Waiting for a permission'
    case 'question':
      return 'Claude is asking you something'
    case 'plan':
      return 'A plan is ready for you'
    case 'rateLimit':
      return 'You have hit a limit'
    case 'trouble':
      return `Something broke in ${project}`
  }
}

/** Тело пуша: телефонный воркер открывает его и рисует уведомление. */
export const pushBody = (input: {
  reason: PushReason
  project: string
  target: string
  agentId: string
  sessionId: string
}): string =>
  JSON.stringify({
    reason: input.reason,
    title: pushTitle(input.reason, input.project, input.target),
    project: input.project,
    agentId: input.agentId,
    sessionId: input.sessionId,
  })
