import { ASK_TEXT_MAX } from '@shared/ask-text'
import type { InboxItem, InboxActionKind } from '@shared/inbox'
import { isInboxAsking } from '@shared/inbox'

import type {
  InboxItemWire,
  InboxQuestionWire,
} from '@agentic-workstation/remote-protocol/inbox-wire-types'

import { cutText } from './fit'

/**
 * Что телефон может ответить уведомлению (ADR 0245, 0257, 0259, 0307). Разрешить, принять план и
 * отказать с телефона можно всегда, как в окне: длина просьбы ответа не закрывает. Просьба едет
 * целиком, а не влезла - началом и с флагом `truncated`, по которому телефон говорит, что это не всё.
 */

/**
 * Сколько просьбы едет телефону - по очереди, пока вся лента не влезет в кадр: сначала целиком.
 * Несколько огромных просьб делят кадр поровну, а не вытесняют из ленты друг друга.
 */
export const ASK_STEPS = [ASK_TEXT_MAX, 16 * 1024, 4 * 1024] as const

/**
 * Кнопки, которые телефон нажимает в IDE. Открыть файл машины - за столом: места, куда открыть
 * файл, у телефона нет; прогон, разговор прогона, календарь, карточку и адрес https телефон
 * открывает сам, своим экраном (showRun, openChat, showCalendar, open).
 */
const PHONE_BUTTONS: ReadonlySet<InboxActionKind> = new Set([
  'reply',
  'run',
  'dismiss',
  'allow',
  'deny',
  'approve',
  'revise',
  'answer',
  'runAgain',
  'resume',
  'syncCalendar',
])

/** Вопросы AskUserQuestion проводом - тем видом, что рисует окно. */
export const questionsWire = (item: InboxItem): InboxQuestionWire[] =>
  item.questions.map((question) => ({
    question: question.question,
    header: question.header,
    multiSelect: question.multiSelect,
    options: question.options.map(({ label, description }) => ({ label, description })),
  }))

/** Ждущая ответа просьба: её тексты едут телефону целиком, а не началом. */
export const isAskOnPhone = (item: InboxItem): boolean => isInboxAsking(item) && item.arrivedAt > 0

/** Примет ли IDE нажатие с телефона. */
export const takesFromPhone = (kind: InboxActionKind): boolean => PHONE_BUTTONS.has(kind)

const isAskWire = (item: InboxItemWire): boolean =>
  item.doneAt === 0 && ['permission', 'plan', 'question'].includes(item.kind)

/** Просьба с текстами не длиннее limit; урезанная - с флагом, чужое уведомление - как есть. */
export const askUpTo = (item: InboxItemWire, limit: number): InboxItemWire => {
  if (!isAskWire(item)) return item

  const body = cutText(item.body, limit)
  const detail = cutText(item.detail, limit)

  return body === item.body && detail === item.detail
    ? item
    : { ...item, body, detail, truncated: true }
}

/**
 * Просьба, которую урезал хвост кадра. Вопросы с вариантами, ставшие короче, ответа не примут: ответ
 * ложится по тексту вопроса, и урезанный IDE не узнает - кнопка гаснет и говорит об этом.
 */
export const cutAskWire = (whole: InboxItemWire, cut: InboxItemWire): InboxItemWire => {
  if (!isAskWire(whole)) return cut

  const isAnswerable = JSON.stringify(cut.questions) === JSON.stringify(whole.questions)

  return {
    ...cut,
    truncated: true,
    actions: isAnswerable
      ? cut.actions
      : cut.actions.map((one) => (one.kind === 'answer' ? { ...one, atPhone: false } : one)),
  }
}
