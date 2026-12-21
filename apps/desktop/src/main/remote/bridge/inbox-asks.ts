import type { InboxItem, InboxActionKind } from '@shared/inbox'
import { isInboxAsking } from '@shared/inbox'

import type {
  InboxItemWire,
  InboxQuestionWire,
} from '@agentic-workstation/remote-protocol/inbox-wire-types'

import { sizeOf, cutText } from './fit'

/**
 * Что телефон может ответить уведомлению (ADR 0245, 0257, 0259) и что ему для этого нужно видеть
 * целиком. Одобрить - разрешить вызов, принять план, отправить ответ на вопросы - можно только то,
 * что телефон показал целиком: команда с безобидным началом или план с хвостом иначе
 * одобрялись бы вслепую, как и вопрос хода (fit-pending.ts). Отказать можно всегда.
 */

/**
 * Просьба, которая ждёт ответа, - целиком: подробность, слова о ней, план, вопросы. Длиннее этого её
 * с телефона не одобрить, только отклонить.
 */
export const ASK_ON_PHONE = 16 * 1024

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

/** Кнопки, которые одобряют: им нужна просьба целиком. */
const APPROVING: ReadonlySet<string> = new Set(['allow', 'approve', 'answer'])

/** Вопросы AskUserQuestion проводом - тем видом, что рисует окно. */
export const questionsWire = (item: InboxItem): InboxQuestionWire[] =>
  item.questions.map((question) => ({
    question: question.question,
    header: question.header,
    multiSelect: question.multiSelect,
    options: question.options.map(({ label, description }) => ({ label, description })),
  }))

const isOpenAsk = (item: InboxItem): boolean => isInboxAsking(item) && item.arrivedAt > 0

/** Ждущая ответа просьба: её тексты едут телефону целиком, а не началом. */
export const isAskOnPhone = isOpenAsk

/** Просьба, которую IDE урезала сама или которая длиннее, чем едет телефону. */
export const isCutAsk = (item: InboxItem): boolean =>
  isOpenAsk(item) &&
  (item.detailCut ||
    [item.detail, item.body].some((text) => cutText(text, ASK_ON_PHONE) !== text) ||
    sizeOf(questionsWire(item)) > ASK_ON_PHONE)

/** Примет ли IDE нажатие с телефона: одобрение - только того, что видно целиком. */
export const takesFromPhone = (item: InboxItem, kind: InboxActionKind): boolean =>
  PHONE_BUTTONS.has(kind) && !(APPROVING.has(kind) && isCutAsk(item))

/** Просьба, которую урезал кадр: одобрить её с телефона уже нельзя, отклонить - можно. */
export const blindAsk = (item: InboxItemWire): InboxItemWire =>
  item.doneAt === 0 && ['permission', 'plan', 'question'].includes(item.kind)
    ? {
        ...item,
        truncated: true,
        actions: item.actions.map((one) =>
          APPROVING.has(one.kind) ? { ...one, atPhone: false } : one,
        ),
      }
    : item
