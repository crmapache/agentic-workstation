import { useState } from 'react'

import type { AskedQuestion } from './QuestionFields.types'
import { pickOption, allAnswered, questionAnswers } from './QuestionFields.utils'

/**
 * Ответ на вопросы с вариантами, пока его набирают: что отмечено и что написано своими словами у
 * каждого вопроса. Одно состояние у вопроса хода и у вопроса прогона в уведомлении (ADR 0259).
 */
export const useQuestionAnswers = (questions: readonly AskedQuestion[]) => {
  const [picked, setPicked] = useState<Record<number, string[]>>({})
  const [own, setOwn] = useState<Record<number, string>>({})
  const answers = questionAnswers(questions, picked, own)

  return {
    picked,
    own,
    answers,
    ready: questions.length > 0 && allAnswered(answers),
    pick: (index: number, multi: boolean) => (label: string) =>
      setPicked((current) => ({
        ...current,
        [index]: pickOption(current[index] ?? [], label, multi),
      })),
    write: (index: number) => (value: string) =>
      setOwn((current) => ({ ...current, [index]: value })),
  }
}

export type QuestionAnswersState = ReturnType<typeof useQuestionAnswers>
