import type {
  InboxItemWire,
  InboxActionWire,
  InboxRatingWire,
} from '@agentic-workstation/remote-protocol/inbox-wire-types'

import { WORDS_KINDS, OUTCOME_WORDS, PRESSED_KINDS, PRESSED_BEFORE } from './notices.constants'

/**
 * Что телефон делает с кнопкой уведомления (ADR 0245, 0259): жмёт её в IDE (press), открывает
 * своим экраном карточку трекера (card), прогон задания (run), разговор прогона (chat - вкладкой в
 * IDE и разговором здесь), календарь (calendar), запись хранилища (vault), адрес https - браузером
 * (link); прочее - за столом.
 */
export type ButtonPlan =
  'press' | 'card' | 'link' | 'run' | 'chat' | 'calendar' | 'vault' | 'computer'

/** Телефон знает эту кнопку, и IDE примет её нажатие отсюда. */
const isPressed = ({ kind, atPhone }: InboxActionWire): boolean =>
  PRESSED_KINDS.has(kind) && (atPhone ?? PRESSED_BEFORE.has(kind))

export const planOf = (action: InboxActionWire, item: InboxItemWire): ButtonPlan => {
  if (isPressed(action)) return 'press'
  if (action.kind === 'open' && action.card) return 'card'
  if (action.kind === 'open' && action.url) return 'link'
  if (action.kind === 'showRun' && item.run) return 'run'
  if (action.kind === 'openChat' && item.run) return 'chat'
  if (action.kind === 'showCalendar') return 'calendar'
  if (action.kind === 'openVault' && action.entry && item.project) return 'vault'

  return 'computer'
}

/**
 * Вопросы прогона, на которые телефон отвечает формой: ждут ответа и доехали целиком - ответ
 * ложится по тексту вопроса.
 */
export const askedQuestions = (item: InboxItemWire) =>
  isOpen(item) && item.kind === 'question' && !item.truncated ? (item.questions ?? []) : []

export const isOpen = (item: InboxItemWire): boolean => item.doneAt === 0

/** Кнопки, которые отказывают: рядом с ними общая «закрыть» значила бы то же самое. */
const DECLINES: ReadonlySet<string> = new Set(['deny', 'revise'])

/** Своим словам есть куда уйти: у открытого есть ответ в разговор или запуск. */
export const takesWords = (item: InboxItemWire): boolean =>
  isOpen(item) && item.actions.some((action) => WORDS_KINDS.has(action.kind))

/**
 * Просьба доехала не целиком: здесь её начало, о чём и говорит плашка; ответить можно (ADR 0307).
 * У вопросов с вариантами начала нет - о них говорит строка про кнопки за столом.
 */
export const isCutAsk = (item: InboxItemWire): boolean =>
  isOpen(item) && item.truncated === true && item.kind !== 'question'

/** Есть кнопки, которые жмут только за столом: телефон говорит об этом строкой. */
export const hasComputerButtons = (item: InboxItemWire): boolean =>
  isOpen(item) && item.actions.some((action) => planOf(action, item) === 'computer')

/** Открытые и закрытые - в порядке IDE: открытые новые первыми, закрытые - последние первыми. */
export const sectionsOf = (items: readonly InboxItemWire[]) => ({
  open: items.filter(isOpen),
  closed: items.filter((item) => !isOpen(item)),
})

/** Последнее нажатие пальца, как его ведёт мутация. */
type RatingSent = {
  isError: boolean
  submittedAt: number
  variables: { rating: InboxRatingWire | null } | undefined
}

/**
 * Оценка на экране (ADR 0308): нажатая - пока лента старше нажатия (updatedAt - когда она пришла),
 * дальше - та, что в ленте. Отказ IDE возвращает прежнюю.
 */
export const ratingNow = (
  rating: InboxRatingWire | null,
  { isError, submittedAt, variables }: RatingSent,
  updatedAt: number,
): InboxRatingWire | null =>
  variables && !isError && submittedAt > updatedAt ? variables.rating : rating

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
 * крестик окна) - всегда последней и одна. Рядом с рабочим deny общей нет: закрыть разрешение и
 * есть отказать, и вторая кнопка читалась бы как «решу потом».
 */
export const footerOf = (
  item: InboxItemWire,
): { actions: InboxActionWire[]; needsDismiss: boolean } => {
  const dismiss = item.actions.find((action) => action.kind === 'dismiss')
  const rest = item.actions.filter((action) => action.kind !== 'dismiss')
  const denies = rest.some(
    (action) => DECLINES.has(action.kind) && planOf(action, item) === 'press',
  )

  return { actions: dismiss ? [...rest, dismiss] : rest, needsDismiss: !dismiss && !denies }
}
