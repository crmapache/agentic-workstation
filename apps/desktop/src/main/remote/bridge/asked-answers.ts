import type { Question, QuestionAnswers } from '@shared/conversation'

import type { Redact } from './fit'

/**
 * Ответ телефона на вопросы с вариантами - словами IDE. Ответ ложится по тексту вопроса, а телефон
 * видел его с метками вместо папок машины (redact.ts): «Delete {project}/a.ts?». Без обратной
 * подмены ответ на такой вопрос не нашёл бы своего, а модель получила бы вариант с меткой. Ответ
 * не на эти вопросы отпадает.
 */
export const answersInIdeWords = (
  questions: readonly Question[],
  given: QuestionAnswers,
  redact: Redact,
): QuestionAnswers =>
  Object.fromEntries(
    questions.flatMap(({ question, options }) => {
      const said = given[redact(question)] ?? given[question]

      if (said === undefined) return []

      const answer = options.reduce((text, { label }) => {
        const seen = redact(label)

        return seen === label ? text : text.replaceAll(seen, () => label)
      }, said)

      return [[question, answer]]
    }),
  )
