import { it, expect, describe, afterEach } from 'vitest'

import { ASK_TEXT_MAX } from '@shared/ask-text'

import type { InventoryMessage } from '@agentic-workstation/remote-protocol/agent-messages'
import type {
  InboxItemWire,
  InboxListWire,
} from '@agentic-workstation/remote-protocol/inbox-wire-types'

import { settle, bridgeSetup, stopBridges } from '../__fixtures__/fake-bridge'
import { RECENT_PATH, PROJECT_PATH } from '../__fixtures__/fake-ide'
import { buttonOf, noticeOf, fakeInbox } from '../__fixtures__/fake-inbox'
import { sizeOf } from './fit'
import { ASK_STEPS } from './inbox-asks'
import { fitInbox, BODY_ON_PHONE, CLOSED_ON_PHONE } from './inbox-wire'
import { projectKey } from './project-keys'
import { READ_BUDGET } from './reads-fit'

afterEach(stopBridges)

const uuid = (n: number) => `0e0b5a54-7a51-4f43-9d0e-${String(n).padStart(12, '0')}`

const CARD = 'aw://tracker/card/9c1d2e3f-4a5b-4c6d-8e7f-001122334455'

const inboxSetup = () => {
  const setup = bridgeSetup()
  const inbox = fakeInbox()

  setup.ide.ports.inbox = { sources: inbox.sources, revision: 3 }

  return { ...setup, inbox }
}

const dataOf = <T>(outcome: unknown): T => (outcome as { data: T }).data

describe('лента уведомлений на телефоне (ADR 0245)', () => {
  it('открытые новые первыми, за ними закрытые; запланированное не едет, пути - метками', async () => {
    const { command, inbox } = inboxSetup()

    inbox.state.items = [
      noticeOf({ id: uuid(1), title: 'Later', arrivedAt: 0, deliverAt: 9_999_999 }),
      noticeOf({ id: uuid(2), body: `See ${PROJECT_PATH}/src/app.ts`, tone: 'attention' }),
      noticeOf({ id: uuid(3), doneAt: 2000, outcome: 'dismissed' }),
      noticeOf({ id: uuid(4), quiet: true, projectPath: '' }),
      noticeOf({ id: uuid(5), doneAt: 3000, outcome: 'Ship it' }),
    ]

    const list = dataOf<InboxListWire>(await command('inbox.list', {}))

    expect(list.cut).toBe(false)
    expect(list.items.map((item) => item.id)).toEqual([uuid(2), uuid(4), uuid(5), uuid(3)])
    expect(list.items[0]).toMatchObject({
      level: 'attention',
      body: 'See {project}/src/app.ts',
      project: { key: projectKey(PROJECT_PATH), name: 'secret-client' },
    })
    expect(list.items[1]).toMatchObject({ level: 'quiet', project: null })
    expect(JSON.stringify(list)).not.toContain('/Users/someone')
  })

  it('кнопка open: карточка - ключом проекта и id, https - адресом, путь машины не едет', async () => {
    const { command, inbox } = inboxSetup()
    const actions = [
      buttonOf({ id: 'b0', kind: 'open', value: CARD }),
      buttonOf({ id: 'b1', kind: 'open', value: 'https://ci.example/run/7' }),
      buttonOf({ id: 'b2', kind: 'open', value: `${PROJECT_PATH}/report.html` }),
      buttonOf({ id: 'b3', kind: 'open', value: '#412' }),
    ]

    inbox.state.items = [
      noticeOf({ id: uuid(1), actions }),
      noticeOf({ id: uuid(2), actions, doneAt: 2000 }),
    ]
    inbox.state.cards.set(CARD, { projectPath: RECENT_PATH, cardId: 'card-1' })
    // Карточка с доски проекта, которого IDE телефону не называла: экран карточки её не откроет.
    inbox.state.cards.set('#412', { projectPath: '/Users/someone/elsewhere', cardId: 'card-2' })

    const [open, closed] = dataOf<InboxListWire>(await command('inbox.list', {})).items

    expect(open?.actions.map((one) => [one.id, one.card, one.url])).toEqual([
      ['b0', { projectKey: projectKey(RECENT_PATH), cardId: 'card-1' }, null],
      ['b1', null, 'https://ci.example/run/7'],
      ['b2', null, null],
      ['b3', null, null],
    ])
    expect(JSON.stringify(open)).not.toContain('report.html')
    // У закрытого кнопок на экране нет - и карточки ему не ищутся.
    expect(closed?.actions.every((one) => one.card === null && one.url === null)).toBe(true)
    expect(inbox.calls).toEqual([
      ['cardOf', CARD, PROJECT_PATH],
      ['cardOf', '#412', PROJECT_PATH],
    ])
  })

  it('не влезло в кадр - открытые впереди, отпадают старые; суть урезана с пометкой', async () => {
    const { command, inbox } = inboxSetup()
    const body = 'x'.repeat(BODY_ON_PHONE * 3)

    inbox.state.items = [
      ...Array.from({ length: 90 }, (_, index) => noticeOf({ id: uuid(index), body })),
      ...Array.from({ length: CLOSED_ON_PHONE + 5 }, (_, index) =>
        noticeOf({ id: uuid(100 + index), body, doneAt: 5000 - index }),
      ),
    ]

    const list = dataOf<InboxListWire>(await command('inbox.list', {}))

    expect(list.cut).toBe(true)
    expect(list.items[0]?.id).toBe(uuid(0))
    expect(list.items.every((item) => item.doneAt === 0)).toBe(true)
    expect(list.items[0]?.body.length).toBeLessThan(BODY_ON_PHONE + 200)
    expect(list.items[0]?.body).toContain('not shown on the phone')
    expect(sizeOf(list)).toBeLessThanOrEqual(READ_BUDGET)
  })

  it('закрытых - не больше потолка, последние закрытые первыми', async () => {
    const { command, inbox } = inboxSetup()

    inbox.state.items = Array.from({ length: CLOSED_ON_PHONE + 5 }, (_, index) =>
      noticeOf({ id: uuid(index), doneAt: 1000 + index }),
    )

    const list = dataOf<InboxListWire>(await command('inbox.list', {}))

    expect(list.items).toHaveLength(CLOSED_ON_PHONE)
    expect(list.items[0]?.id).toBe(uuid(CLOSED_ON_PHONE + 4))
    expect(list.items.at(-1)?.id).toBe(uuid(5))
  })

  it('урезанная лента меряется целиком, вместе с пометкой cut', () => {
    const items = Array.from(
      { length: 5 },
      (_, index) => ({ id: uuid(index), body: 'y'.repeat(1000) }) as InboxItemWire,
    )
    const fitted = fitInbox(items, 2500)

    expect(fitted.cut).toBe(true)
    expect(fitted.items.slice(0, 2).map((item) => item.body.length)).toEqual([1000, 1000])
    expect(fitted.items.length).toBeLessThan(items.length)
    expect(sizeOf(fitted)).toBeLessThanOrEqual(2500)
  })
})

describe('кнопки уведомлений с телефона', () => {
  const withButtons = () => {
    const setup = inboxSetup()

    setup.inbox.state.items = [
      noticeOf({
        id: uuid(1),
        actions: [
          buttonOf({ id: 'b0', kind: 'reply', label: 'Ship it', value: 'yes' }),
          buttonOf({ id: 'b1', kind: 'run', run: { kind: 'card', cardId: 'card-1' } }),
          buttonOf({ id: 'showRun', kind: 'showRun' }),
          buttonOf({ id: 'b3', kind: 'open', value: '/Users/someone/x.txt' }),
        ],
      }),
      noticeOf({ id: uuid(2), doneAt: 2000 }),
      noticeOf({ id: uuid(3), arrivedAt: 0, deliverAt: 9_999_999 }),
    ]

    return setup
  }

  it('reply и run - нажатием ленты IDE со словами человека', async () => {
    const { command, inbox } = withButtons()

    expect(
      await command('inbox.act', { itemId: uuid(1), actionId: 'b0', text: 'and tag it' }),
    ).toMatchObject({ ok: true })
    expect(await command('inbox.act', { itemId: uuid(1), actionId: 'b1' })).toMatchObject({
      ok: true,
    })
    expect(inbox.calls).toEqual([
      ['act', { itemId: uuid(1), actionId: 'b0', text: 'and tag it', answers: null }],
      ['act', { itemId: uuid(1), actionId: 'b1', text: '', answers: null }],
    ])
  })

  it('прочие кнопки - за столом; закрытое, запланированное и чужая кнопка - отказ без нажатия', async () => {
    const { command, inbox } = withButtons()

    expect(await command('inbox.act', { itemId: uuid(1), actionId: 'showRun' })).toMatchObject({
      ok: false,
      code: 'refused',
      detail: 'atComputer',
    })
    expect(await command('inbox.act', { itemId: uuid(1), actionId: 'b3' })).toMatchObject({
      detail: 'atComputer',
    })
    expect(await command('inbox.act', { itemId: uuid(1), actionId: 'nope' })).toMatchObject({
      detail: 'buttonGone',
    })
    expect(await command('inbox.act', { itemId: uuid(2), actionId: 'b0' })).toMatchObject({
      detail: 'noticeGone',
    })
    // Запланированное нажать нечем, а закрыть - можно: так напоминание отменяют (ADR 0259).
    expect(await command('inbox.act', { itemId: uuid(3), actionId: 'b0' })).toMatchObject({
      detail: 'noticeGone',
    })
    expect(await command('inbox.dismiss', { itemId: uuid(2) })).toMatchObject({
      detail: 'noticeGone',
    })
    expect(inbox.calls).toEqual([])
  })

  it('отказ ленты - словом телефона; незнакомый - сбоем', async () => {
    const { command, inbox } = withButtons()

    inbox.state.outcome = { ok: false, code: 'chatGone' }
    expect(await command('inbox.act', { itemId: uuid(1), actionId: 'b0' })).toMatchObject({
      code: 'refused',
      detail: 'chatGone',
    })

    inbox.state.outcome = { ok: false, code: 'sendFailed' }
    expect(await command('inbox.act', { itemId: uuid(1), actionId: 'b1' })).toMatchObject({
      detail: 'cardNotSent',
    })

    inbox.state.outcome = { ok: false, code: 'notWritten' }
    expect(await command('inbox.act', { itemId: uuid(1), actionId: 'b1' })).toMatchObject({
      code: 'failed',
    })
  })

  it('закрыть и прочитано - теми же методами, что крестик и вид окна', async () => {
    const { command, inbox } = withButtons()

    expect(await command('inbox.dismiss', { itemId: uuid(1) })).toMatchObject({ ok: true })
    expect(await command('inbox.read', { itemIds: [uuid(1)] })).toMatchObject({ ok: true })
    expect(inbox.calls).toEqual([
      ['dismiss', [uuid(1)]],
      ['markRead', [uuid(1)]],
    ])
  })

  it('лента ещё не поднялась - отказ своим словом', async () => {
    const { command, ide } = inboxSetup()

    ide.ports.inbox = { sources: null, revision: 0 }

    expect(await command('inbox.list', {})).toMatchObject({
      code: 'refused',
      detail: 'inboxNotReady',
    })
  })
})

describe('ответ на разрешение с телефона (ADR 0257, 0307)', () => {
  const ask = (over: Partial<Parameters<typeof noticeOf>[0]> = {}) =>
    noticeOf({
      id: uuid(1),
      kind: 'permission',
      tool: 'Vault',
      detail: 'username: old → new',
      actions: [
        buttonOf({ id: 'vault-edit-yes', kind: 'allow', label: 'Apply', value: 'yes' }),
        buttonOf({ id: 'vault-edit-no', kind: 'deny', label: 'Deny' }),
        buttonOf({ id: 'showRun', kind: 'showRun' }),
      ],
      ...over,
    })
  const pressable = (item: InboxItemWire | undefined) =>
    item?.actions.filter((one) => one.atPhone).map((one) => one.id)

  it('allow и deny жмутся, кнопка говорит об этом сама; показать прогон - за столом', async () => {
    const { command, inbox } = inboxSetup()

    inbox.state.items = [ask()]

    const [item] = dataOf<InboxListWire>(await command('inbox.list', {})).items

    expect(item?.truncated).toBe(false)
    expect(pressable(item)).toEqual(['vault-edit-yes', 'vault-edit-no'])

    for (const actionId of ['vault-edit-yes', 'vault-edit-no'])
      expect(await command('inbox.act', { itemId: uuid(1), actionId })).toMatchObject({ ok: true })

    expect(inbox.calls.map(([, request]) => request)).toEqual([
      { itemId: uuid(1), actionId: 'vault-edit-yes', text: '', answers: null },
      { itemId: uuid(1), actionId: 'vault-edit-no', text: '', answers: null },
    ])
  })

  it('длинная просьба едет целиком; урезанная IDE - с флагом, а разрешить можно обе', async () => {
    const { command, inbox } = inboxSetup()
    const long = `${'x'.repeat(ASK_TEXT_MAX - 10)} | sh`

    inbox.state.items = [ask({ detail: long }), ask({ id: uuid(2), detailCut: true })]

    const { items } = dataOf<InboxListWire>(await command('inbox.list', {}))

    expect(items.map((item) => item.truncated)).toEqual([false, true])
    expect(items[0]?.detail).toBe(long)

    for (const item of items) {
      expect(pressable(item)).toEqual(['vault-edit-yes', 'vault-edit-no'])
      expect(
        await command('inbox.act', { itemId: item.id, actionId: 'vault-edit-yes' }),
      ).toMatchObject({ ok: true })
    }

    expect(inbox.calls).toHaveLength(2)
  })

  it('много огромных просьб делят кадр: доходят все, началом и с флагом, и жмутся', async () => {
    const { command, inbox } = inboxSetup()

    inbox.state.items = Array.from({ length: 24 }, (_, index) =>
      ask({ id: uuid(index), detail: 'z'.repeat(ASK_TEXT_MAX) }),
    )

    const list = dataOf<InboxListWire>(await command('inbox.list', {}))

    expect(list.cut).toBe(false)
    expect(list.items).toHaveLength(24)

    for (const item of list.items) {
      expect(item.truncated).toBe(true)
      expect(item.detail.length).toBeGreaterThanOrEqual(ASK_STEPS[2])
      expect(pressable(item)).toEqual(['vault-edit-yes', 'vault-edit-no'])
    }
  })

  it('хвост кадра урезал вопросы: ответ на них закрыт, разрешение рядом - нет', () => {
    const wire = (kind: 'question' | 'permission', id: string): InboxItemWire => ({
      id,
      kind,
      level: 'attention',
      tone: 'attention',
      title: '',
      body: '',
      source: '',
      project: null,
      tool: '',
      detail: '',
      createdAt: 1,
      arrivedAt: 1,
      readAt: 0,
      doneAt: 0,
      outcome: '',
      progress: null,
      actions: [
        {
          id: 'yes',
          kind: kind === 'question' ? 'answer' : 'allow',
          label: '',
          primary: true,
          card: null,
          url: null,
          atPhone: true,
        },
      ],
      questions: [{ question: 'q'.repeat(3000), header: '', options: [], multiSelect: false }],
    })
    const cut = (['question', 'permission'] as const).map(
      (kind) => fitInbox([wire(kind, 'a')], 2000).items[0],
    )

    expect(cut.map((item) => [item?.truncated, item?.actions[0]?.atPhone])).toEqual([
      [true, false],
      [true, true],
    ])
  })
})

describe('уведомления в списке машины', () => {
  it('номер версии и число ждущих, как на колокольчике; перемена - новый список', async () => {
    const { bridge, say, next, sentTo, inbox, ide } = inboxSetup()
    const inventories = () =>
      sentTo().filter((message): message is InventoryMessage => message.k === 'inventory')

    inbox.state.items = [
      noticeOf({ id: uuid(1) }),
      noticeOf({ id: uuid(2), readAt: 5000 }),
      noticeOf({ id: uuid(3), kind: 'question', readAt: 5000 }),
    ]
    say({ k: 'inventory' })

    expect((await next('inventory')).inbox).toEqual({ revision: 3, count: 2 })

    if (ide.ports.inbox) ide.ports.inbox.revision = 4
    bridge.inboxChanged()
    await settle(400)

    expect(inventories().at(-1)?.inbox).toEqual({ revision: 4, count: 2 })

    ide.ports.inbox = { sources: null, revision: 4 }
    bridge.inboxChanged()
    await settle(400)

    expect(inventories().at(-1)?.inbox).toBeUndefined()
  })
})
