import { it, expect, describe } from 'vitest'

import { pickOption, allAnswered, questionAnswers } from './QuestionFields.utils'

const questions = [
  { question: 'Which?', header: 'Pick', options: [], multiSelect: false },
  { question: 'What else?', header: 'More', options: [], multiSelect: true },
]

describe('ответы на вопрос хода', () => {
  it('по тексту вопроса: у одного свой текст вместо выбора, у нескольких - рядом с отмеченными', () => {
    const answers = questionAnswers(
      questions,
      { 0: ['A'], 1: ['X', 'Y'] },
      { 0: '  my own  ', 1: 'and Z' },
    )

    expect(answers).toEqual({ 'Which?': 'my own', 'What else?': 'X, Y, and Z' })
    expect(allAnswered(answers)).toBe(true)
  })

  it('выбор варианта: один - заменяет прежний, несколько - включает и выключает', () => {
    expect(pickOption(['A'], 'B', false)).toEqual(['B'])
    expect(pickOption(['A'], 'B', true)).toEqual(['A', 'B'])
    expect(pickOption(['A', 'B'], 'A', true)).toEqual(['B'])
  })

  it('без ответа на любой вопрос - отправить нельзя', () => {
    expect(allAnswered(questionAnswers(questions, { 0: ['A'] }, {}))).toBe(false)
  })
})
