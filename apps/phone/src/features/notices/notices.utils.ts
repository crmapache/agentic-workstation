import type {
  InboxItemWire,
  InboxActionWire,
} from '@agentic-workstation/remote-protocol/inbox-wire-types'

import { WORDS_KINDS, OUTCOME_WORDS, PRESSED_KINDS } from './notices.constants'

/**
 * Что телефон делает с кнопкой уведомления (ADR 0245): жмёт её в IDE (press), открывает карточку
 * трекера своим экраном (card) или адрес https своим браузером (link); прочее - за столом.
 */
export type ButtonPlan = 'press' | 'card' | 'link' | 'computer'

export const planOf = (action: InboxActionWire): ButtonPlan => {
  if (PRESSED_KINDS.has(action.kind)) return 'press'
  if (action.kind === 'open' && action.card) return 'card'
  if (action.kind === 'open' && action.url) return 'link'

  return 'computer'
}

export const isOpen = (item: InboxItemWire): boolean => item.doneAt === 0

/** Своим словам есть куда уйти: у открытого есть ответ в разговор или запуск. */
export const takesWords = (item: InboxItemWire): boolean =>
  isOpen(item) && item.actions.some((action) => WORDS_KINDS.has(action.kind))

/** Есть кнопки, которые жмут только за столом: телефон говорит об этом строкой. */
export const hasComputerButtons = (item: InboxItemWire): boolean =>
  isOpen(item) && item.actions.some((action) => planOf(action) === 'computer')

/** Открытые и закрытые - в порядке IDE: открытые новые первыми, закрытые - последние первыми. */
export const sectionsOf = (items: readonly InboxItemWire[]) => ({
  open: items.filter(isOpen),
  closed: items.filter((item) => !isOpen(item)),
})

/** Чем закрыто: слово закрытия (свой текст), вид нажатой кнопки без подписи или подпись как есть. */
export const outcomeOf = (
  item: InboxItemWire,
):
  | { kind: 'word'; key: string }
  | { kind: 'action'; key: string }
  | { kind: 'text'; text: string } => {
  if (OUTCOME_WORDS.has(item.outcome)) return { kind: 'word', key: item.outcome }

  const pressed = item.actions.find((one) => one.kind === item.outcome && !one.label)

  return pressed ? { kind: 'action', key: pressed.kind } : { kind: 'text', text: item.outcome }
}

/**
 * Кнопки внизу экрана: своя dismiss уведомления, если она есть, иначе общая «закрыть» (как
 * крестик окна) - всегда последней и одна.
 */
export const footerOf = (
  item: InboxItemWire,
): { actions: InboxActionWire[]; ownDismiss: boolean } => {
  const dismiss = item.actions.find((action) => action.kind === 'dismiss')
  const rest = item.actions.filter((action) => action.kind !== 'dismiss')

  return { actions: dismiss ? [...rest, dismiss] : rest, ownDismiss: dismiss !== undefined }
}
