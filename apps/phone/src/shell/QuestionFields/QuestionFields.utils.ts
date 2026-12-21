import { questionAnswer } from '@agentic-workstation/feed-rules/question-answer'

import type { AskedQuestion } from './QuestionFields.types'

/**
 * Ответы на вопросы с вариантами - как их ждёт CLI: по тексту вопроса, одно правило с окном IDE
 * (feed-rules/question-answer). У одного из многих свой текст и есть выбор, у нескольких - встаёт
 * к отмеченным через запятую.
 */
export const questionAnswers = (
  questions: readonly AskedQuestion[],
  picked: Record<number, string[]>,
  own: Record<number, string>,
): Record<string, string> =>
  Object.fromEntries(
    questions.map((question, index) => [
      question.question,
      questionAnswer(question.multiSelect, picked[index] ?? [], own[index] ?? ''),
    ]),
  )

/** Ответ есть на каждый вопрос - можно отправлять. */
export const allAnswered = (answers: Record<string, string>): boolean =>
  Object.values(answers).every((answer) => answer !== '')

/** Выбор варианта: один из многих - заменяет прежний, несколько - включает и выключает. */
export const pickOption = (current: readonly string[], label: string, multi: boolean): string[] =>
  multi
    ? current.includes(label)
      ? current.filter((one) => one !== label)
      : [...current, label]
    : [label]
