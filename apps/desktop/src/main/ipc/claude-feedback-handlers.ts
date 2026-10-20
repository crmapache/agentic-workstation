import type { BrowserWindow } from 'electron'

import type { FeedbackSendRequest } from '@shared/claude-feedback'
import {
  FEEDBACK_KINDS,
  FEEDBACK_LINK_IDS,
  FEEDBACK_MAX_TEXT_CHARS,
  FEEDBACK_MAX_EMAIL_CHARS,
} from '@shared/claude-feedback'
import type { ClaudeFeedbackInvokeContract } from '@shared/ipc/claude-feedback.contract'

import type { ClaudeService } from '../claude/claude-service'
import { createFeedbackDesk } from '../claude/feedback/feedback-host'
import type { InvokeHandlers } from './handle'
import { assertOneOf, assertString } from './validate'

const conversationIdOf = (value: unknown): string | null => {
  if (value === null) return null

  assertString(value, 'conversationId')

  return value
}

/** Отправка из окна: текст не пустой и не длиннее потолка, почта разумной длины. */
const parseSendRequest = (request: Record<string, unknown>): FeedbackSendRequest => {
  const { text, email, logs } = request

  assertString(text, 'text')
  assertString(email, 'email')

  const trimmed = text.trim()

  if (!trimmed || trimmed.length > FEEDBACK_MAX_TEXT_CHARS) throw new Error('Недопустимый текст')
  if (email.length > FEEDBACK_MAX_EMAIL_CHARS) throw new Error('Недопустимая почта')
  if (typeof logs !== 'boolean') throw new Error('Ожидался флаг logs')

  return {
    kind: assertOneOf(request['kind'], FEEDBACK_KINDS, 'kind'),
    text: trimmed,
    email: email.trim(),
    logs,
    conversationId: conversationIdOf(request['conversationId']),
  }
}

/**
 * Каналы обратной связи автору. Стол (файлы, отчёт, отправка) один на приложение: выбранные
 * файлы ждут, пока человек не вернётся к экрану, а не живут с окном.
 */
export const createFeedbackHandlers = (
  claude: ClaudeService,
  getWindow: () => BrowserWindow | null,
): Pick<InvokeHandlers, keyof ClaudeFeedbackInvokeContract> => {
  const desk = createFeedbackDesk(claude, getWindow)

  return {
    'feedback:state': () => desk.state(),
    'feedback:attach': () => desk.attach(),
    'feedback:detach': ({ id }) => {
      assertString(id, 'id')

      return desk.detach(id)
    },
    'feedback:report': ({ conversationId }) => desk.report(conversationIdOf(conversationId)),
    'feedback:send': (request) => desk.send(parseSendRequest(request)),
    'feedback:openLink': ({ link }) => desk.openLink(assertOneOf(link, FEEDBACK_LINK_IDS, 'link')),
  }
}
