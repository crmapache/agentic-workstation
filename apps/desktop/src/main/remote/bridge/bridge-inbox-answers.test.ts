import { it, expect, describe, afterEach } from 'vitest'

import { ASK_TEXT_MAX } from '@shared/ask-text'

import type { InboxListWire } from '@agentic-workstation/remote-protocol/inbox-wire-types'

import { bridgeSetup, stopBridges } from '../__fixtures__/fake-bridge'
import { PROJECT_PATH } from '../__fixtures__/fake-ide'
import { buttonOf, noticeOf, fakeInbox } from '../__fixtures__/fake-inbox'
import { projectKey } from './project-keys'

afterEach(stopBridges)

const uuid = (n: number) => `0e0b5a54-7a51-4f43-9d0e-${String(n).padStart(12, '0')}`

const inboxSetup = () => {
  const setup = bridgeSetup()
  const inbox = fakeInbox()

  setup.ide.ports.inbox = { sources: inbox.sources, revision: 3 }

  return { ...setup, inbox }
}

const dataOf = <T>(outcome: unknown): T => (outcome as { data: T }).data

const RUN = { kind: 'task' as const, taskId: 't1', runId: 'r1' }

const question = (over = {}) =>
  noticeOf({
    id: uuid(1),
    kind: 'question',
    origin: RUN,
    requestId: 'req-1',
    questions: [
      {
        question: 'Which day?',
        header: 'Day',
        multiSelect: false,
        options: [
          { label: 'Friday', description: '' },
          { label: 'Monday', description: 'next week' },
        ],
      },
    ],
    actions: [
      buttonOf({ id: 'answer', kind: 'answer', primary: true }),
      buttonOf({ id: 'showRun', kind: 'showRun' }),
    ],
    ...over,
  })

const plan = (body: string, over = {}) =>
  noticeOf({
    id: uuid(2),
    kind: 'plan',
    origin: RUN,
    requestId: 'req-2',
    body,
    actions: [
      buttonOf({ id: 'approve', kind: 'approve', primary: true }),
      buttonOf({ id: 'revise', kind: 'revise' }),
    ],
    ...over,
  })

describe('ответы уведомлений с телефона (ADR 0259)', () => {
  it('вопросы едут формой, прогон - ключом проекта и id; ответ - на каждый вопрос', async () => {
    const { command, inbox } = inboxSetup()

    inbox.state.items = [question()]

    const [item] = dataOf<InboxListWire>(await command('inbox.list', {})).items

    expect(item?.questions?.[0]).toMatchObject({ question: 'Which day?', multiSelect: false })
    expect(item?.run).toEqual({ projectKey: projectKey(PROJECT_PATH), runId: 'r1' })
    expect(item?.actions.map((one) => [one.id, one.atPhone])).toEqual([
      ['answer', true],
      ['showRun', false],
    ])

    expect(
      await command('inbox.act', { itemId: uuid(1), actionId: 'answer', answers: {} }),
    ).toMatchObject({ ok: false, code: 'badArgs' })
    expect(
      await command('inbox.act', {
        itemId: uuid(1),
        actionId: 'answer',
        answers: { 'Which day?': 'Friday', 'Other?': 'x' },
      }),
    ).toMatchObject({ ok: true })
    expect(inbox.calls).toEqual([
      [
        'act',
        { itemId: uuid(1), actionId: 'answer', text: '', answers: { 'Which day?': 'Friday' } },
      ],
    ])
  })

  it('вопрос с папкой проекта в тексте и в варианте: ответ ложится на слова IDE', async () => {
    const { command, inbox } = inboxSetup()
    const file = `${PROJECT_PATH}/a.ts`

    inbox.state.items = [
      question({
        questions: [
          {
            question: `Delete ${file}?`,
            header: '',
            multiSelect: false,
            options: [
              { label: `Keep ${file}`, description: '' },
              { label: 'Delete', description: '' },
            ],
          },
        ],
      }),
    ]

    expect(
      await command('inbox.act', {
        itemId: uuid(1),
        actionId: 'answer',
        answers: { 'Delete {project}/a.ts?': 'Keep {project}/a.ts' },
      }),
    ).toMatchObject({ ok: true })
    expect(inbox.calls[0]?.[1]).toMatchObject({
      answers: { [`Delete ${file}?`]: `Keep ${file}` },
    })
  })

  it('план любой длины одобряется и правится словами; урезанный IDE - с флагом (ADR 0307)', async () => {
    const { command, inbox } = inboxSetup()

    inbox.state.items = [
      plan('Do A, then B.'),
      plan('x'.repeat(10), { id: uuid(3), detailCut: true }),
      plan('y'.repeat(ASK_TEXT_MAX), { id: uuid(4) }),
    ]

    const { items } = dataOf<InboxListWire>(await command('inbox.list', {}))

    expect(items.map((item) => item.truncated)).toEqual([false, true, false])
    expect(items[2]?.body.length).toBe(ASK_TEXT_MAX)

    expect(
      await command('inbox.act', { itemId: uuid(2), actionId: 'revise', text: 'Skip B' }),
    ).toMatchObject({ ok: true })
    expect(await command('inbox.act', { itemId: uuid(3), actionId: 'approve' })).toMatchObject({
      ok: true,
    })
    expect(await command('inbox.act', { itemId: uuid(3), actionId: 'revise' })).toMatchObject({
      ok: true,
    })
    expect(inbox.calls.map(([, request]) => (request as { actionId: string }).actionId)).toEqual([
      'revise',
      'approve',
      'revise',
    ])
  })

  it('запланированные - отдельным разделом, ближние первыми; закрыть их можно, нажать - нет', async () => {
    const { command, inbox } = inboxSetup()

    inbox.state.items = [
      noticeOf({ id: uuid(1), kind: 'reminder', arrivedAt: 0, deliverAt: 9_000 }),
      noticeOf({ id: uuid(2), kind: 'reminder', arrivedAt: 0, deliverAt: 5_000 }),
      noticeOf({ id: uuid(3) }),
    ]

    const list = dataOf<InboxListWire>(await command('inbox.list', {}))

    expect(list.items.map((item) => item.id)).toEqual([uuid(3)])
    expect(list.scheduled?.map((item) => [item.id, item.deliverAt])).toEqual([
      [uuid(2), 5_000],
      [uuid(1), 9_000],
    ])
    expect(await command('inbox.dismiss', { itemId: uuid(2) })).toMatchObject({ ok: true })
    expect(await command('inbox.read', { itemIds: [uuid(2)] })).toMatchObject({ ok: true })
  })

  it('напоминание и очистка закрытых - методами ленты, отказ - словом', async () => {
    const { command, inbox } = inboxSetup()
    const reminder = { title: 'Call Anna', body: 'About Friday', deliverAt: 1_900_000_000_000 }

    expect(await command('inbox.remind', reminder)).toMatchObject({ ok: true })
    expect(await command('inbox.clearDone', {})).toMatchObject({ ok: true })
    expect(inbox.calls).toEqual([['remind', reminder], ['clearDone']])

    inbox.state.outcome = { ok: false, code: 'badTime' }
    expect(await command('inbox.remind', reminder)).toMatchObject({
      code: 'refused',
      detail: 'badTime',
    })
  })
})

describe('уборка ленты ИИ с телефона (ADR 0290)', () => {
  it('начать, отменить, вернуть всё и одно - теми же действиями, что у окна', async () => {
    const { command, inbox } = inboxSetup()

    inbox.state.items = [
      noticeOf({
        id: uuid(1),
        doneAt: 2000,
        outcome: 'tidied',
        tidied: { reason: 'The call is over', wasRead: false },
      }),
    ]

    for (const name of ['inbox.tidy', 'inbox.dropTidy', 'inbox.undoTidy'] as const) {
      expect(await command(name, {})).toMatchObject({ ok: true })
    }

    expect(await command('inbox.putBack', { itemId: uuid(1) })).toMatchObject({ ok: true })
    expect(inbox.calls).toEqual([['tidy'], ['dropTidy'], ['undoTidy'], ['putBack', uuid(1)]])

    // Закрытое человеком телефон не вернёт: его кнопка уже сработала.
    inbox.state.items = [noticeOf({ id: uuid(1), doneAt: 2000, outcome: 'dismissed' })]
    expect(await command('inbox.putBack', { itemId: uuid(1) })).toMatchObject({
      code: 'refused',
      detail: 'noticeGone',
    })
  })

  it('палец ставится показанному, открытому и закрытому, и едет обратно в ленте (ADR 0308)', async () => {
    const { command, inbox } = inboxSetup()

    inbox.state.items = [
      noticeOf({ id: uuid(1) }),
      noticeOf({ id: uuid(2), doneAt: 2000, outcome: 'dismissed', rating: 'down' }),
      noticeOf({ id: uuid(3), kind: 'reminder', arrivedAt: 0 }),
    ]

    const { items } = dataOf<InboxListWire>(await command('inbox.list', {}))

    expect(items.map((item) => item.rating)).toEqual([null, 'down'])

    expect(await command('inbox.rate', { itemId: uuid(1), rating: 'up' })).toMatchObject({
      ok: true,
    })
    expect(await command('inbox.rate', { itemId: uuid(2), rating: null })).toMatchObject({
      ok: true,
    })

    for (const itemId of [uuid(3), uuid(4)]) {
      expect(await command('inbox.rate', { itemId, rating: 'up' })).toMatchObject({
        code: 'refused',
        detail: 'noticeGone',
      })
    }

    expect(inbox.calls).toEqual([
      ['rate', uuid(1), 'up'],
      ['rate', uuid(2), null],
    ])
  })

  it('лента несёт ход уборки, есть ли что разбирать и причину закрытого; пути - метками', async () => {
    const { command, inbox } = inboxSetup()
    const list = async () => dataOf<InboxListWire>(await command('inbox.list', {}))

    inbox.state.items = [
      noticeOf({ id: uuid(1), kind: 'question' }),
      noticeOf({
        id: uuid(2),
        doneAt: 2000,
        outcome: 'tidied',
        tidied: { reason: 'The call is over', wasRead: false },
      }),
    ]

    const data = await list()

    expect(data.tidy).toEqual({ can: false, now: null })
    expect(data.items.map((item) => item.tidied)).toEqual([null, { reason: 'The call is over' }])

    inbox.state.items = [noticeOf({ id: uuid(1) })]
    inbox.state.tidy = {
      state: 'failed',
      error: 'noAnswer',
      detail: `cannot read ${PROJECT_PATH}/x`,
    }

    expect((await list()).tidy).toEqual({
      can: true,
      now: { state: 'failed', error: 'noAnswer', detail: 'cannot read {project}/x' },
    })
  })
})
