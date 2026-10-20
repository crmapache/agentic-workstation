import { it, expect, describe } from 'vitest'

import type { AsideView } from '@shared/claude-panel'

import type { CliMessage } from '../cli/cli-messages'
import { CliReplyError } from '../cli/cli-process'
import type { ConversationRuntime } from '../conversation/conversation-runtime'
import { AsideDesk } from './aside-desk'
import type { AsideEnding } from './side-question'

/** Процесс разговора: ответы на служебные запросы держит тест, отмена - ошибкой CLI. */
const fakeProcess = () => {
  const replies = new Map<
    string,
    { resolve: (value: unknown) => void; reject: (error: Error) => void }
  >()
  const requests: Record<string, unknown>[] = []
  const process = {
    control: (request: Record<string, unknown>, id: string) =>
      new Promise((resolve, reject) => {
        requests.push(request)
        replies.set(id, { resolve, reject })
      }),
    cancelControl: (id: string) =>
      replies.get(id)?.reject(new CliReplyError('Side question cancelled')),
  }

  return { process, replies, requests }
}

const setup = (ready: Promise<unknown>) => {
  const views: AsideView[] = []
  let sleeps = 0
  const runtime = {
    meta: { id: 'c1' },
    isFree: true,
    isDisposed: false,
    process: null as unknown,
    prepareProcess: () => ready.then((process) => (runtime.process = process)),
    scheduleSleep: () => (sleeps += 1),
  }
  const desk = new AsideDesk(() => runtime as unknown as ConversationRuntime)

  desk.onChange = (view) => views.push(view)

  const heard = { lines: [] as CliMessage[], endings: [] as AsideEnding[] }
  const listener = {
    progress: (line: CliMessage) => heard.lines.push(line),
    end: (ending: AsideEnding) => heard.endings.push(ending),
  }

  return { desk, views, heard, listener, sleeps: () => sleeps }
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('вопрос сбоку за телефон', () => {
  it('ход и ответ - его слушателю, цепочка окна не трогается, процесс снова спит', async () => {
    const { process, replies, requests } = fakeProcess()
    const { desk, views, heard, listener, sleeps } = setup(Promise.resolve(process))
    const history = [
      {
        id: '',
        question: 'q0',
        askedAt: 0,
        state: 'answered' as const,
        text: 'a0',
        notice: '',
        failure: null,
        message: '',
        retry: null,
      },
    ]
    const id = desk.askFor('c1', ' why? ', history, listener)

    await flush()

    expect(requests[0]).toMatchObject({
      subtype: 'side_question',
      question: 'why?',
      history: [{ question: 'q0', response: 'a0' }],
    })
    expect(
      desk.progress({
        type: 'system',
        subtype: 'control_request_progress',
        request_id: id,
        status: 'started',
      }),
    ).toBe(true)

    replies.get(id)?.resolve({ response: 'because' })
    await flush()

    expect(heard.lines).toHaveLength(1)
    expect(heard.endings).toEqual([{ state: 'answered', text: 'because', notice: '' }])
    expect(views).toEqual([])
    expect(desk.thread('c1').exchanges).toEqual([])
    expect(sleeps()).toBe(1)
  })

  it('отмена до того, как процесс поднялся: конец сразу, вопрос не уходит вовсе', async () => {
    const { process, requests } = fakeProcess()
    let raise: (value: unknown) => void = () => undefined
    const { desk, heard, listener } = setup(new Promise((resolve) => (raise = resolve)))
    const id = desk.askFor('c1', 'hi', [], listener)

    desk.cancel('c1', id)
    raise(process)
    await flush()

    expect(heard.endings).toEqual([{ state: 'cancelled' }])
    expect(requests).toEqual([])
  })

  it('отмена в пути - ошибкой CLI, один конец; чужой разговор отменить не может', async () => {
    const { process } = fakeProcess()
    const { desk, heard, listener } = setup(Promise.resolve(process))
    const id = desk.askFor('c1', 'hi', [], listener)

    await flush()
    desk.cancel('c2', id)
    await flush()
    expect(heard.endings).toEqual([])

    desk.cancel('c1', id)
    desk.cancel('c1', id)
    await flush()

    expect(heard.endings).toEqual([{ state: 'cancelled' }])
  })
})
