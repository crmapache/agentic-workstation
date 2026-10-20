import { it, expect, describe } from 'vitest'

import type { DraftChip, DraftToken } from '@shared/claude-draft'

import {
  answerFor,
  togglePick,
  askAnswered,
  openOwnAnswer,
  firstUnanswered,
  pasteIntoOwnAnswer,
} from './ask-draft.utils'
import { EMPTY_ASK_DRAFT } from './ask-draft.utils'
import { editorGoes, editorLabel, editorChoice } from './editor-context.utils'
import {
  improveShown,
  improveLanded,
  improveResult,
  improveRequest,
  improveStarted,
  improveTakenBack,
} from './improve.utils'
import { enterAction } from './send-key.utils'

const file: DraftChip = { kind: 'file', value: 'a.ts' }
const image: DraftChip = { kind: 'img', value: 'Image #2', data: 'data:image/png;base64,AA' }

describe('улучшение промпта', () => {
  it('чипы - маркерами, команда в начале не переписывается', () => {
    const request = improveRequest([
      { kind: 'chip', chip: { kind: 'cmd', value: 'review' } },
      { kind: 'text', value: ' fix ' },
      { kind: 'chip', chip: file },
      { kind: 'text', value: ' like ' },
      { kind: 'chip', chip: image },
    ])

    expect(request?.draft).toBe('fix [[1]] like [[2]]')
    expect(request?.attachments).toEqual(['[[1]] - the file a.ts', '[[2]] - Image #2'])
    expect(
      improveRequest([
        { kind: 'chip', chip: file },
        { kind: 'text', value: ' ' },
      ]),
    ).toBeNull()
  })

  it('ответ обратно: маркеры на места, повтор один раз, потерянный - в конец', () => {
    const request = improveRequest([
      { kind: 'text', value: 'a ' },
      { kind: 'chip', chip: file },
      { kind: 'text', value: ' b ' },
      { kind: 'chip', chip: image },
    ])

    expect(
      request && improveResult(request, '```\nFirst [[2]], then [[2]] and [[7]]\n```'),
    ).toEqual([
      { kind: 'text', value: 'First ' },
      { kind: 'chip', chip: image },
      { kind: 'text', value: ', then  and ' },
      { kind: 'chip', chip: file },
      { kind: 'text', value: ' ' },
    ])
    expect(request && improveResult(request, '   ')).toBeNull()
  })

  it('второе нажатие - от исходника, возврат - к своим словам, отвергнутое помнится', () => {
    const field: DraftToken[] = [{ kind: 'text', value: 'mine' }]
    const request = improveRequest(field)

    if (!request) throw new Error('нет запроса')

    const first = improveLanded(improveStarted(undefined, request, field), 'take 1')
    const second = improveStarted(first, improveRequest([{ kind: 'text', value: 'take 1' }])!, [])

    expect(second.source.draft).toBe('mine')
    expect(second.before).toBe(field)
    expect(improveTakenBack(improveLanded(second, 'take 2')).attempts).toEqual(['take 1', 'take 2'])
    expect(improveShown(first, field).applied).toBe(false)
  })
})

describe('клавиша отправки', () => {
  const key = (shiftKey = false, metaKey = false) => ({ shiftKey, metaKey, ctrlKey: false })

  it('Enter: отправляет и Enter, и Cmd+Enter; Shift+Enter - перенос', () => {
    expect(enterAction('enter', key())).toBe('send')
    expect(enterAction('enter', key(false, true))).toBe('send')
    expect(enterAction('enter', key(true))).toBe('newline')
  })

  it('Cmd+Enter: любой другой Enter переносит строку', () => {
    expect(enterAction('modEnter', key())).toBe('newline')
    expect(enterAction('modEnter', key(true))).toBe('newline')
    expect(enterAction('modEnter', key(false, true))).toBe('send')
  })
})

describe('открытый файл в сообщении', () => {
  const ref = { path: 'src/a.ts', name: 'a.ts', from: 3, to: 5 }

  it('исключение на одно сообщение - для тех же строк, в обе стороны', () => {
    expect(editorLabel(ref)).toBe('a.ts:3-5')
    expect(editorGoes(true, { key: 'src/a.ts#3-5', on: false }, ref)).toBe(false)
    expect(editorGoes(true, { key: 'src/a.ts#1-2', on: false }, ref)).toBe(true)
    expect(editorChoice(false, { key: 'src/a.ts#3-5', on: true }, ref)).toBe('once')
    expect(editorChoice(false, undefined, ref)).toBe('never')
  })
})

describe('ответы на вопрос', () => {
  const single = { question: 'Which?', header: '', multiSelect: false, options: [] }
  const multi = { ...single, question: 'Many?', multiSelect: true }

  it('одиночный выбор заменяет и закрывает свой ответ, множественный - галочки', () => {
    const own = openOwnAnswer(EMPTY_ASK_DRAFT, single, 0)
    const picked = togglePick(own, single, 0, 'A')

    expect(picked.custom[0]).toBeUndefined()
    expect(
      answerFor(togglePick(togglePick(EMPTY_ASK_DRAFT, multi, 1, 'x'), multi, 1, 'y'), 1),
    ).toBe('x, y')
  })

  it('цифры идут к первому неотвеченному, вставленный путь - в место каретки', () => {
    const draft = togglePick(EMPTY_ASK_DRAFT, single, 0, 'A')

    expect(firstUnanswered([single, multi], draft)).toBe(1)
    expect(askAnswered([single, multi], draft)).toBe(false)
    expect(
      pasteIntoOwnAnswer({ picks: {}, custom: { 0: 'see here' } }, 0, ['/tmp/a.png'], 3, 3)
        .custom[0],
    ).toBe('see /tmp/a.png here')
  })
})
