import type { Question, QuestionAnswers } from '@shared/conversation'
import type { DraftToken } from '@shared/message-draft'
import { isPastedImage } from '@shared/message-draft'

import { questionAnswer } from '@agentic-workstation/feed-rules/question-answer'

import type { AskDraft } from './ask-draft.types'
import { tokenText } from './draft.utils'

/**
 * Ответы на вопрос с вариантами, пока их собирают (как в ACC, feed/askDraft). Черновик
 * живёт вне карточки: карточку пересобирает смена вкладки, а собранные ответы пропадать
 * не должны. Вопрос - по номеру в запросе, вариант - по подписи (так ответ уходит CLI).
 */

export const EMPTY_ASK_DRAFT: AskDraft = { picks: {}, custom: {}, parked: {} }

const without = <T>(record: Record<number, T>, index: number): Record<number, T> => {
  if (record[index] === undefined) return record

  const { [index]: _gone, ...rest } = record

  return rest
}

/** Поле своего ответа закрыто: набранное - в parked, до следующей отметки «Other». */
const closeOwn = (draft: AskDraft, index: number): Pick<AskDraft, 'custom' | 'parked'> => {
  const typed = draft.custom[index]

  if (typed === undefined) return { custom: draft.custom, parked: draft.parked }

  return {
    custom: without(draft.custom, index),
    parked: typed.length > 0 ? { ...draft.parked, [index]: typed } : draft.parked,
  }
}

/**
 * Нажат вариант. Одиночный выбор заменяет ответ и закрывает «свой ответ» (набранное ждёт в
 * parked); множественный - галочка туда-обратно, «свой ответ» там - такая же галочка рядом.
 */
export const togglePick = (
  draft: AskDraft,
  question: Question,
  index: number,
  label: string,
): AskDraft => {
  const selected = draft.picks[index] ?? []

  if (!question.multiSelect) {
    return { picks: { ...draft.picks, [index]: [label] }, ...closeOwn(draft, index) }
  }

  const next = selected.includes(label)
    ? selected.filter((pick) => pick !== label)
    : [...selected, label]

  return { ...draft, picks: { ...draft.picks, [index]: next } }
}

/**
 * Нажата «Other». Выключена - включается: на её месте поле, в нём то, что набирали в прошлый
 * раз. Включена: у нескольких вариантов это галочка, как у соседей, - снимается, поле закрывается,
 * набранное ждёт в parked; у одного из многих выбранный кружок так и остаётся выбранным.
 */
export const toggleOwnAnswer = (draft: AskDraft, question: Question, index: number): AskDraft => {
  if (draft.custom[index] !== undefined) {
    return question.multiSelect ? { picks: draft.picks, ...closeOwn(draft, index) } : draft
  }

  return {
    picks: question.multiSelect ? draft.picks : { ...draft.picks, [index]: [] },
    custom: { ...draft.custom, [index]: draft.parked[index] ?? [] },
    parked: without(draft.parked, index),
  }
}

export const writeOwnAnswer = (draft: AskDraft, index: number, tokens: DraftToken[]): AskDraft => ({
  ...draft,
  custom: { ...draft.custom, [index]: tokens },
})

/**
 * Свой ответ текстом для CLI. Ответ уходит только текстом, байтов картинки рядом нет: файл и
 * картинка - ссылкой «@путь», как в сообщении (вставленная картинка - путём, куда IDE её записала;
 * не записалась - ссылки нет). Остальные чипы - тем же текстом, что в сообщении.
 */
export const ownAnswerText = (tokens: readonly DraftToken[]): string =>
  tokens
    .map((token) => {
      if (token.kind === 'chip' && token.chip.kind === 'img') {
        const { chip } = token

        if (chip.path) return `@${chip.path}`
        if (isPastedImage(chip)) return ''
      }

      return tokenText(token)
    })
    .join('')

/** Ответ на один вопрос (feed-rules/question-answer): галочки и свой текст - через запятую. */
export const answerFor = (question: Question, draft: AskDraft, index: number): string =>
  questionAnswer(
    question.multiSelect,
    draft.picks[index] ?? [],
    ownAnswerText(draft.custom[index] ?? []),
  )

/** Все ли вопросы отвечены - можно отправлять. */
export const askAnswered = (questions: readonly Question[], draft: AskDraft): boolean =>
  questions.length > 0 &&
  questions.every((question, index) => answerFor(question, draft, index).length > 0)

/** Первый неотвеченный после after; -1 - таких нет. Туда идут цифры. */
export const firstUnanswered = (
  questions: readonly Question[],
  draft: AskDraft,
  after = -1,
): number =>
  questions.findIndex(
    (question, index) => index > after && answerFor(question, draft, index).length === 0,
  )

/**
 * Куда ведёт Enter после вопроса from, когда ответили не на всё: к следующему неотвеченному,
 * а если дальше всё отвечено - к первому неотвеченному сверху (его пропустили).
 */
export const nextUnanswered = (
  questions: readonly Question[],
  draft: AskDraft,
  from: number,
): number => {
  const after = firstUnanswered(questions, draft, from)

  return after >= 0 ? after : Math.max(firstUnanswered(questions, draft), 0)
}

/** Ответы для CLI по тексту вопроса. */
export const askAnswers = (questions: readonly Question[], draft: AskDraft): QuestionAnswers =>
  Object.fromEntries(
    questions.map((question, index) => [question.question, answerFor(question, draft, index)]),
  )
