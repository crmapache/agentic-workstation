import { it, vi, expect, describe, afterEach, beforeEach } from 'vitest'

import type { InboxItem } from '@shared/inbox'

import type { TaskService } from '../tasks/task-service'
import { TaskHarness } from '../tasks/__fixtures__/task-harness'
import { settle } from '../scenarios/engine/__fixtures__/fake-cli'
import type { FakeCli } from '../scenarios/engine/__fixtures__/fake-cli'
import { InboxAgent } from './inbox-agent'
import type { InboxCards } from './inbox-cards'
import { action, blankItem } from './inbox-items'
import { keyedPost } from './inbox-rules'
import type { InboxService } from './inbox-service'

/**
 * Уведомления-действия (ADR 0243): кнопка run (задание со словами человека, карточка в очередь),
 * open по карточке, замена по ключу и тихий уровень. Задания - на подделке CLI.
 */

const harness = new TaskHarness()
let clis: FakeCli[] = []
let arrived: InboxItem[] = []

beforeEach(async () => {
  await harness.open()
  ;({ clis, arrived } = harness)
})

afterEach(() => harness.close())

/** Агент уведомлений проекта без разговора: кнопки run от него не зависят. */
const agentOf = (inbox: InboxService, tasks: TaskService, cards: InboxCards | null = null) =>
  new InboxAgent(
    inbox,
    () => ({ origin: { kind: 'none' }, source: 'Watcher' }),
    () => undefined,
    { task: (taskId) => tasks.task(taskId), cards: () => cards },
    { nameOf: (path) => path, isSeen: () => true },
  )

const caller = () => ({ projectPath: harness.dir, conversationId: null })

describe('кнопка run (ADR 0243)', () => {
  it('запускает задание словами человека: кнопка несёт текст, поле ответа дописывает', async () => {
    const { tasks, inbox } = await harness.start(() => ({ kind: 'say', text: 'Sent.' }))
    const taskId = await harness.saved(tasks)
    const posted = agentOf(inbox, tasks).post(caller(), {
      title: 'Draft for Anna',
      body: '',
      level: 'normal',
      at: '',
      key: '',
      buttons: [
        { label: 'Send', type: 'run', value: 'Send draft 2 to Anna', task: taskId, card: '' },
      ],
    })

    expect(
      await inbox.act({ itemId: posted.id, actionId: 'b0', text: 'add hi', answers: null }),
    ).toMatchObject({ ok: true })
    await settle()

    const said = clis[0]?.heard[0] ?? ''

    expect(said).toContain('<person-words>')
    expect(said).toContain('pressed «Send» on the notification «Draft for Anna»')
    expect(said).toContain('The button carries: Send draft 2 to Anna')
    expect(said).toContain('They wrote: add hi')
    expect(inbox.all().find((item) => item.id === posted.id)?.progress?.state).toBe('done')
  })

  it('нажатие во время идущего прогона встаёт в очередь и не теряется', async () => {
    const { tasks, inbox } = await harness.start((said) =>
      said.includes('Send')
        ? { kind: 'say', text: 'Sent.' }
        : { kind: 'ask', tool: 'Bash', input: { command: 'ls' }, then: 'ok' },
    )
    const taskId = await harness.saved(tasks)
    const going = await tasks.runNow(taskId, { text: 'sort mail', from: 'person', itemId: '' })

    await settle()

    const posted = agentOf(inbox, tasks).post(caller(), {
      title: 'Draft for Anna',
      body: '',
      level: 'normal',
      at: '',
      key: '',
      buttons: [{ label: 'Send', type: 'run', value: 'Send it', task: taskId, card: '' }],
    })

    expect(
      await inbox.act({ itemId: posted.id, actionId: 'b0', text: '', answers: null }),
    ).toMatchObject({ ok: true })
    expect(inbox.all().find((item) => item.id === posted.id)?.progress?.state).toBe('queued')

    tasks.stop(going.ok ? going.runId : '')
    await settle()

    expect(clis).toHaveLength(2)
    expect(clis[1]?.heard[0]).toContain('The button carries: Send it')
    expect(inbox.all().find((item) => item.id === posted.id)?.progress?.state).toBe('done')
  })

  it('задание чужого проекта кнопке не дать', async () => {
    const { tasks, inbox } = await harness.start(() => ({ kind: 'say', text: 'ok' }))
    const taskId = await harness.saved(tasks)

    expect(() =>
      agentOf(inbox, tasks).post(
        { projectPath: `${harness.dir}/other`, conversationId: null },
        {
          title: 'Go',
          body: '',
          level: 'normal',
          at: '',
          key: '',
          buttons: [{ label: 'Go', type: 'run', value: '', task: taskId, card: '' }],
        },
      ),
    ).toThrow(/no task/)
  })

  it('карточка уходит в очередь своего сценария, open открывает окно карточки', async () => {
    const { tasks, inbox } = await harness.start(() => ({ kind: 'say', text: 'ok' }))
    const reveal = { projectPath: harness.dir, trackerProjectId: 'tp', cardId: 'c12' }
    const cards: InboxCards = {
      idIn: (reference) => (reference === '#12' ? 'c12' : null),
      find: vi.fn(() => Promise.resolve(reveal)),
      reveal: vi.fn(() => Promise.resolve()),
      send: vi.fn(() => Promise.resolve(true as const)),
      openArtifact: () => Promise.resolve(false),
    }

    inbox.cards = cards

    const posted = agentOf(inbox, tasks, cards).post(caller(), {
      title: 'Card #12 is ready',
      body: '',
      level: 'normal',
      at: '',
      key: '',
      buttons: [
        { label: 'Open card', type: 'open', value: '#12', task: '', card: '' },
        { label: 'Queue it', type: 'run', value: '', task: '', card: '#12' },
      ],
    })

    await inbox.act({ itemId: posted.id, actionId: 'b0', text: '', answers: null })
    expect(cards.find).toHaveBeenCalledWith('aw://tracker/card/c12', harness.dir)
    expect(cards.reveal).toHaveBeenCalledWith(reveal)

    await inbox.act({ itemId: posted.id, actionId: 'b1', text: '', answers: null })
    expect(cards.send).toHaveBeenCalledWith('c12', harness.dir)
    expect(inbox.all().find((item) => item.id === posted.id)?.progress?.state).toBe('sent')
  })
})

describe('ключ и уровень (ADR 0243)', () => {
  it('тот же ключ в том же проекте заменяет на месте, в другом проекте - нет', async () => {
    const { tasks, inbox } = await harness.start(() => ({ kind: 'say', text: 'ok' }))
    const agent = agentOf(inbox, tasks)
    const notice = (body: string) => ({
      title: 'Teams',
      body,
      level: 'normal' as const,
      at: '',
      key: 'teams-digest',
      buttons: [],
    })
    const first = agent.post(caller(), notice('3 new'))
    const second = agent.post(caller(), notice('5 new'))

    agent.post({ projectPath: `${harness.dir}/other`, conversationId: null }, notice('1 new'))

    const mine = inbox.all().filter((item) => item.projectPath === harness.dir)

    expect(second.id).toBe(first.id)
    expect(mine).toHaveLength(1)
    expect(mine[0]?.body).toBe('5 new')
    expect(inbox.all()).toHaveLength(2)
  })

  it('то же самое ещё раз - без звука и баннера; тихое - вовсе без них', async () => {
    const { tasks, inbox } = await harness.start(() => ({ kind: 'say', text: 'ok' }))
    const agent = agentOf(inbox, tasks)
    const notice = { title: 'Teams', body: 'same', at: '', key: 'k', buttons: [] }

    agent.post(caller(), { ...notice, level: 'normal' })
    agent.post(caller(), { ...notice, level: 'normal' })

    expect(arrived).toHaveLength(1)

    agent.post(caller(), { ...notice, key: '', level: 'quiet' })

    expect(inbox.all().find((item) => item.quiet)).toBeDefined()
  })

  it('cancel_notification - и по ключу', async () => {
    const { tasks, inbox } = await harness.start(() => ({ kind: 'say', text: 'ok' }))
    const agent = agentOf(inbox, tasks)

    agent.post(caller(), {
      title: 'Teams',
      body: '',
      level: 'normal',
      at: '',
      key: 'digest',
      buttons: [],
    })

    expect(agent.cancel(caller(), { id: '', key: 'digest' })).toEqual({ cancelled: true })
    expect(() => agent.cancel(caller(), { id: '', key: 'other' })).toThrow()
  })
})

describe('keyedPost', () => {
  const item = (patch: Partial<InboxItem>) =>
    blankItem({ kind: 'message', title: 'T', projectPath: '/p', key: 'k', ...patch })

  it('вопрос прогона ключом не заменяется, закрытое открывается заново со сроком нового', () => {
    const now = Date.now()
    const asking = item({
      kind: 'question',
      requestId: 'r',
      arrivedAt: now - 10,
      deliverAt: now - 10,
    })
    const closed = item({ arrivedAt: now - 10, deliverAt: now - 10, doneAt: now - 5 })

    expect(keyedPost([asking], item({}), now).replaced).toBeNull()

    const reopened = keyedPost([closed], item({ deliverAt: now }), now)

    expect(reopened).toMatchObject({ replaced: closed.id, same: false })
    expect(reopened.posted).toMatchObject({ id: closed.id, doneAt: 0, deliverAt: now })
  })

  it('открытое заменяется на своём месте: срок в ленте прежний, время показа - новое', () => {
    const now = Date.now()
    const shown = item({ body: 'a', arrivedAt: now - 60, deliverAt: now - 60, readAt: now - 30 })
    const next = keyedPost(
      [shown],
      item({ body: 'b', deliverAt: now, actions: [action('dismiss')] }),
      now,
    )

    expect(next.posted).toMatchObject({ deliverAt: now - 60, arrivedAt: now, readAt: 0, body: 'b' })
    expect(next.same).toBe(false)
  })
})
