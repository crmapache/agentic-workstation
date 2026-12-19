import { it, vi, expect, describe } from 'vitest'

import { DEFAULT_GOAL } from '@shared/goals'
import type { TaskAuthored, TaskAuthorOutcome } from '@shared/task-author'
import { NO_CHECK } from '@shared/tasks'
import type { TaskDraft, TaskSaved } from '@shared/tasks'

import { taskWritings } from './task-writings'
import type { TaskWritingsHost } from './task-writings'

const DRAFT: TaskDraft = {
  id: null,
  kind: 'schedule',
  name: '',
  projectPath: '/work/acme',
  prompt: '',
  schedule: {
    repeat: 'daily',
    at: 540,
    days: [1, 2, 3, 4, 5],
    monthDay: 1,
    date: '',
    every: 60,
    windows: [],
  },
  enabled: true,
  catchUp: true,
  report: true,
  provider: 'codex',
  model: 'gpt-5',
  effort: 'high',
  permissionMode: 'acceptEdits',
  goal: DEFAULT_GOAL,
  check: NO_CHECK,
  instructions: 'full',
  dailyBudgetUsd: 0,
}

const AUTHORED: TaskAuthored = {
  kind: 'schedule',
  name: 'Codex application',
  prompt: 'Check whether the Codex application was approved.',
  schedule: {
    repeat: 'interval',
    at: 0,
    days: [1, 2, 3, 4, 5],
    monthDay: 1,
    date: '',
    every: 60,
    windows: [],
  },
  catchUp: false,
  report: true,
  goal: DEFAULT_GOAL,
}

const SAVED: TaskSaved = {
  ok: true,
  state: { tasks: [], runs: [], goals: [], checking: [], queued: {} },
  taskId: 't1',
}

/** Ответ автора по требованию теста: resolve отдаёт итог, пока вопрос висит. */
const pendingAuthor = () => {
  const answers: Array<(outcome: TaskAuthorOutcome) => void> = []
  const write = vi.fn<TaskWritingsHost['author']['write']>(
    () => new Promise((resolve) => answers.push(resolve)),
  )
  const cancel = vi.fn<TaskWritingsHost['author']['cancel']>()

  return { write, cancel, answer: (outcome: TaskAuthorOutcome) => answers.shift()?.(outcome) }
}

const setup = (save: TaskWritingsHost['save'] = () => Promise.resolve(SAVED)) => {
  const author = pendingAuthor()
  const changes: string[][] = []
  const saveSpy = vi.fn(save)
  const writings = taskWritings({
    author,
    save: saveSpy,
    folderKnown: (path) => path === '/work/acme',
    onChange: (list) => changes.push(list.map((one) => (one.failure ? 'failed' : 'writing'))),
    now: () => 1_000,
  })

  return { writings, author, save: saveSpy, changes }
}

/** Микрозадачи после ответа автора: итог, сохранение, плашка. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('taskWritings', () => {
  it('ставит плашку сразу, а написанное сохраняет поверх формы и плашку убирает', async () => {
    const { writings, author, save, changes } = setup()
    const started = writings.start(DRAFT, 'Проверяй заявку на Codex')

    expect(started).toMatchObject({
      ok: true,
      writings: [{ description: 'Проверяй заявку на Codex', since: 1_000, failure: null }],
    })
    expect(author.write).toHaveBeenCalledWith(
      '/work/acme',
      expect.any(String),
      'Проверяй заявку на Codex',
    )

    author.answer({ ok: true, task: AUTHORED })
    await settle()

    // Провайдер, модель, усилие и разрешения - из формы, остальное написал ИИ.
    expect(save).toHaveBeenCalledWith({ ...DRAFT, ...AUTHORED })
    expect(writings.view()).toEqual([])
    expect(changes).toEqual([['writing'], []])
  })

  it('отказ ИИ остаётся плашкой с причиной, повтор пишет заново теми же словами', async () => {
    const { writings, author, save } = setup()

    writings.start(DRAFT, 'x')
    author.answer({ ok: false, cancelled: false, error: 'timeout', detail: '' })
    await settle()

    const [failed] = writings.view()

    expect(failed?.failure).toEqual({ error: 'timeout', detail: '' })
    expect(save).not.toHaveBeenCalled()

    writings.retry(failed?.id ?? '')

    expect(writings.view()[0]?.failure).toBeNull()
    expect(author.write).toHaveBeenCalledTimes(2)

    author.answer({ ok: true, task: AUTHORED })
    await settle()

    expect(save).toHaveBeenCalledTimes(1)
    expect(writings.view()).toEqual([])
  })

  it('отмена гасит вопрос, и поздний ответ ничего не сохраняет', async () => {
    const { writings, author, save } = setup()

    writings.start(DRAFT, 'x')

    const id = writings.view()[0]?.id ?? ''

    expect(writings.drop(id)).toEqual([])
    expect(author.cancel).toHaveBeenCalledWith(id)

    author.answer({ ok: true, task: AUTHORED })
    await settle()

    expect(save).not.toHaveBeenCalled()
    expect(writings.view()).toEqual([])
  })

  it('повтор идущего письма второго вопроса не задаёт', () => {
    const { writings, author } = setup()

    writings.start(DRAFT, 'x')
    writings.retry(writings.view()[0]?.id ?? '')

    expect(author.write).toHaveBeenCalledTimes(1)
  })

  it('написанное, которое не сохранилось, - плашкой с кодом сервиса', async () => {
    const { writings, author } = setup(() => Promise.resolve({ ok: false, code: 'badSchedule' }))

    writings.start(DRAFT, 'x')
    author.answer({ ok: true, task: AUTHORED })
    await settle()

    expect(writings.view()[0]?.failure).toEqual({ error: 'notSaved', code: 'badSchedule' })
  })

  it('чужая папка и провайдер только для чата - отказ сразу, без вопроса модели', () => {
    const { writings, author } = setup()

    expect(writings.start({ ...DRAFT, projectPath: '/elsewhere' }, 'x')).toEqual({
      ok: false,
      code: 'badFolder',
    })
    expect(writings.start({ ...DRAFT, provider: 'antigravity' }, 'x')).toEqual({
      ok: false,
      code: 'chatOnly',
    })
    expect(author.write).not.toHaveBeenCalled()
    expect(writings.view()).toEqual([])
  })

  it('исключение автора - отказ failed, а не вечное «пишет»', async () => {
    const { writings, author } = setup()

    author.write.mockImplementationOnce(() => Promise.reject(new Error('boom')))
    vi.spyOn(console, 'warn').mockImplementationOnce(() => undefined)
    writings.start(DRAFT, 'x')
    await settle()

    expect(writings.view()[0]?.failure).toEqual({ error: 'failed', detail: '' })
  })
})
