import { it, expect, describe } from 'vitest'

import type { Question } from '@shared/conversation'
import type { InboxItem } from '@shared/inbox'

import { TOAST_HIDE_MS } from './inbox.constants'
import {
  itemsOf,
  answersOf,
  previewOf,
  readableOf,
  togglePick,
  toastCloseMs,
  answersAtOnce,
  expandedByDefault,
} from './inbox.utils'

const item = (patch: Partial<InboxItem>): InboxItem => ({
  id: 'i',
  kind: 'message',
  tone: 'info',
  title: 'Title',
  body: '',
  source: '',
  projectPath: '',
  origin: { kind: 'none' },
  actions: [],
  questions: [],
  tool: '',
  detail: '',
  reason: '',
  requestId: '',
  createdAt: 1,
  deliverAt: 1,
  arrivedAt: 1,
  readAt: 0,
  doneAt: 0,
  outcome: '',
  key: '',
  quiet: false,
  progress: null,
  ...patch,
})

const question = (text: string, multiSelect = false): Question => ({
  question: text,
  header: '',
  options: [],
  multiSelect,
})

describe('itemsOf', () => {
  it('splits shown, scheduled and closed notifications', () => {
    const state = {
      items: [
        item({ id: 'open' }),
        item({ id: 'later', arrivedAt: 0, deliverAt: 30 }),
        item({ id: 'soon', arrivedAt: 0, deliverAt: 20 }),
        item({ id: 'done', doneAt: 5 }),
      ],
    }

    expect(itemsOf(state, 'open').map((one) => one.id)).toEqual(['open'])
    expect(itemsOf(state, 'scheduled').map((one) => one.id)).toEqual(['soon', 'later'])
    expect(itemsOf(state, 'done').map((one) => one.id)).toEqual(['done'])
  })
})

describe('answersOf', () => {
  it('prefers own words and joins picked options', () => {
    const questions = [question('Send?'), question('Which?', true)]

    expect(answersOf(questions, { 'Send?': ['Yes'], 'Which?': ['A', 'B'] }, {})).toEqual({
      'Send?': 'Yes',
      'Which?': 'A, B',
    })
    expect(answersOf(questions, { 'Which?': ['A'] }, { 'Send?': ' Later ' })).toEqual({
      'Send?': 'Later',
      'Which?': 'A',
    })
    expect(answersOf(questions, { 'Send?': ['Yes'] }, {})).toBeNull()
  })

  it('toggles picks only for multi-select questions', () => {
    expect(togglePick(['A'], 'B', false)).toEqual(['B'])
    expect(togglePick(['A'], 'B', true)).toEqual(['A', 'B'])
    expect(togglePick(['A', 'B'], 'A', true)).toEqual(['B'])
    expect(answersAtOnce([question('One?')])).toBe(true)
    expect(answersAtOnce([question('One?', true)])).toBe(false)
  })
})

describe('previewOf', () => {
  it('says the gist in plain lines', () => {
    expect(previewOf(item({ kind: 'permission', tool: 'Bash', detail: 'ls -la' }))).toBe(
      'Bash: ls -la',
    )
    expect(previewOf(item({ body: '**Invoice** #12\nready' }))).toBe('Invoice #12\nready')
    // Жёсткий перенос Markdown (два пробела в конце) и пустые строки не оставляют следа.
    expect(previewOf(item({ body: '## Call  \n\n  **10:00**   sharp  ' }))).toBe(
      'Call\n10:00 sharp',
    )
  })

  it('keeps the first lines and marks the rest as cut', () => {
    expect(previewOf(item({ body: 'one\ntwo\nthree\nfour' }))).toBe('one\ntwo\nthree…')
    expect(previewOf(item({ body: 'word '.repeat(60) }))).toMatch(/^(word ){31}word…$/)
  })
})

describe('уходит ли карточка из угла сама', () => {
  it('отчёт и сообщение уходят: всё есть на виде уведомлений', () => {
    expect(toastCloseMs(item({ kind: 'message' }))).toBe(TOAST_HIDE_MS)
    expect(toastCloseMs(item({ kind: 'report' }))).toBe(TOAST_HIDE_MS)
  })

  it('вопрос без ответа, «нужно внимание» и напоминание стоят, пока их не закроют', () => {
    expect(toastCloseMs(item({ kind: 'question' }))).toBeUndefined()
    expect(toastCloseMs(item({ kind: 'message', tone: 'attention' }))).toBeUndefined()
    expect(toastCloseMs(item({ kind: 'reminder', tone: 'info' }))).toBeUndefined()
  })
})

describe('карточка уведомления на виде', () => {
  it('раскрыта сама только та, что ждёт ответа: вопрос, разрешение, план', () => {
    expect(expandedByDefault(item({ kind: 'question' }))).toBe(true)
    expect(expandedByDefault(item({ kind: 'permission' }))).toBe(true)
    expect(expandedByDefault(item({ kind: 'plan' }))).toBe(true)
    expect(expandedByDefault(item({ kind: 'report' }))).toBe(false)
    expect(expandedByDefault(item({ kind: 'message' }))).toBe(false)
  })

  it('отвеченный вопрос уходит в Done свёрнутым', () => {
    expect(expandedByDefault(item({ kind: 'question', doneAt: 5 }))).toBe(false)
  })
})

describe('что прочитано, побыв на виду', () => {
  const report = item({ id: 'report', kind: 'report' })
  const question = item({ id: 'question', kind: 'question' })

  it('свёрнутое до шапки не прочитано, раскрытое - да', () => {
    expect(readableOf([report], {})).toEqual([])
    expect(readableOf([report], { report: true })).toEqual(['report'])
  })

  it('ждущее ответа раскрыто само и читается, пока его не свернули', () => {
    expect(readableOf([question], {})).toEqual(['question'])
    expect(readableOf([question], { question: false })).toEqual([])
  })

  it('прочитанное второй раз не отмечается', () => {
    expect(readableOf([item({ id: 'old', readAt: 5 })], { old: true })).toEqual([])
  })
})
