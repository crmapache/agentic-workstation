import { it, expect, describe } from 'vitest'

import {
  answerFor,
  askAnswers,
  togglePick,
  askAnswered,
  ownAnswerText,
  nextUnanswered,
  writeOwnAnswer,
  EMPTY_ASK_DRAFT,
  firstUnanswered,
  toggleOwnAnswer,
} from './ask-draft.utils'

describe('ответы на вопрос', () => {
  const single = { question: 'Which?', header: '', multiSelect: false, options: [] }
  const multi = { ...single, question: 'Many?', multiSelect: true }

  it('одиночный выбор заменяет и закрывает свой ответ, множественный - галочки', () => {
    const own = toggleOwnAnswer(EMPTY_ASK_DRAFT, single, 0)
    const picked = togglePick(own, single, 0, 'A')

    expect(picked.custom[0]).toBeUndefined()
    expect(
      answerFor(multi, togglePick(togglePick(EMPTY_ASK_DRAFT, multi, 1, 'x'), multi, 1, 'y'), 1),
    ).toBe('x, y')
  })

  it('«Other» у нескольких вариантов снимается, набранное возвращается со следующей отметкой', () => {
    const typed = writeOwnAnswer(toggleOwnAnswer(EMPTY_ASK_DRAFT, multi, 0), 0, [
      { kind: 'text', value: 'mine' },
    ])
    const off = toggleOwnAnswer(typed, multi, 0)

    expect(off.custom[0]).toBeUndefined()
    expect(answerFor(multi, off, 0)).toBe('')

    const back = toggleOwnAnswer(off, multi, 0)

    expect(back.custom[0]).toEqual([{ kind: 'text', value: 'mine' }])
    expect(back.parked[0]).toBeUndefined()
  })

  it('у одного из многих повторное нажатие «Other» её не снимает, вариант прячет набранное', () => {
    const typed = writeOwnAnswer(toggleOwnAnswer(EMPTY_ASK_DRAFT, single, 0), 0, [
      { kind: 'text', value: 'mine' },
    ])

    expect(toggleOwnAnswer(typed, single, 0)).toBe(typed)

    const picked = togglePick(typed, single, 0, 'A')

    expect(answerFor(single, picked, 0)).toBe('A')
    expect(toggleOwnAnswer(picked, single, 0).custom[0]).toEqual([{ kind: 'text', value: 'mine' }])
  })

  it('у нескольких вариантов свой ответ уходит вместе с отмеченными', () => {
    const picked = togglePick(togglePick(EMPTY_ASK_DRAFT, multi, 0, 'x'), multi, 0, 'y')
    const draft = writeOwnAnswer(toggleOwnAnswer(picked, multi, 0), 0, [
      { kind: 'text', value: 'and z' },
    ])

    expect(askAnswers([multi], draft)).toEqual({ 'Many?': 'x, y, and z' })
  })

  it('цифры идут к первому неотвеченному', () => {
    const draft = togglePick(EMPTY_ASK_DRAFT, single, 0, 'A')

    expect(firstUnanswered([single, multi], draft)).toBe(1)
    expect(askAnswered([single, multi], draft)).toBe(false)
  })

  it('Enter ведёт к следующему неотвеченному, а с последнего - к пропущенному сверху', () => {
    const third = { ...single, question: 'Third?' }
    const questions = [single, multi, third]
    const secondDone = togglePick(EMPTY_ASK_DRAFT, multi, 1, 'x')

    expect(nextUnanswered(questions, EMPTY_ASK_DRAFT, 0)).toBe(1)
    expect(nextUnanswered(questions, secondDone, 0)).toBe(2)
    expect(nextUnanswered(questions, togglePick(secondDone, third, 2, 'A'), 2)).toBe(0)
  })

  it('свой ответ - текстом: файл и картинка ссылкой на путь, незаписанная вставка - без ссылки', () => {
    const tokens = [
      { kind: 'text' as const, value: 'see ' },
      { kind: 'chip' as const, chip: { kind: 'file' as const, value: 'src/app.ts' } },
      { kind: 'text' as const, value: ' and ' },
      {
        kind: 'chip' as const,
        chip: { kind: 'img' as const, value: 'Image #1', data: 'data:', path: '/p/image 1.png' },
      },
      { kind: 'chip' as const, chip: { kind: 'img' as const, value: 'Image #2', data: 'data:' } },
    ]
    const draft = writeOwnAnswer(toggleOwnAnswer(EMPTY_ASK_DRAFT, single, 0), 0, tokens)

    expect(ownAnswerText(tokens)).toBe('see @src/app.ts and @/p/image 1.png')
    expect(answerFor(single, draft, 0)).toBe('see @src/app.ts and @/p/image 1.png')
    expect(answerFor(single, toggleOwnAnswer(EMPTY_ASK_DRAFT, single, 0), 0)).toBe('')
  })
})
