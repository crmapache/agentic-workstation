import { it, expect, describe, afterEach, beforeEach } from 'vitest'

import type { InboxItem, InboxKind } from '@shared/inbox'
import { noticeLink } from '@shared/notice-link'

import { TaskHarness } from '../tasks/__fixtures__/task-harness'
import { createNotificationsSource } from '../connectors/kinds/notifications/notifications-tools'
import { InboxLink, InboxAgent } from './inbox-agent'
import { action, blankItem } from './inbox-items'
import type { InboxService } from './inbox-service'

/**
 * get_notification (ADR 0256) через источник коннектора, как его зовёт шлюз: любой вид и
 * состояние, чужой и закрытый проект, замена по ключу и то, чего модель видеть не должна.
 */

const harness = new TaskHarness()
let inbox: InboxService

beforeEach(async () => {
  await harness.open()
  ;({ inbox } = await harness.start(() => ({ kind: 'say', text: 'ok' })))
})

afterEach(() => harness.close())

const CLOSED = '/p/closed'

const call = async (name: string, args: Record<string, unknown>) => {
  const link = new InboxLink()

  link.agent = new InboxAgent(
    inbox,
    () => ({ origin: { kind: 'none' }, source: 'Watcher' }),
    () => undefined,
    { task: () => undefined, cards: () => null },
    { nameOf: (path) => path.split('/').at(-1) ?? '', isSeen: (path) => path !== CLOSED },
  )

  const result = await createNotificationsSource(link).callTool(name, args, undefined, {
    id: 'l',
    projectPath: harness.dir,
    workDir: harness.dir,
    conversationId: 'c',
  })
  const [content] = result.content
  const text = content?.type === 'text' ? content.text : ''

  return {
    text,
    failed: result.isError === true,
    json: result.isError ? null : (JSON.parse(text) as unknown),
  }
}

const read = (reference: string) => call('get_notification', { notification: reference })

const posted = (patch: Partial<InboxItem> = {}) =>
  inbox.post(blankItem({ kind: 'report', title: 'Nightly', projectPath: harness.dir, ...patch }))

describe('get_notification', () => {
  it('любой вид и состояние - по ссылке и по голому id', async () => {
    const kinds: InboxKind[] = [
      'question',
      'permission',
      'plan',
      'report',
      'failure',
      'message',
      'reminder',
    ]

    for (const kind of kinds) {
      const item = posted({ kind })

      expect((await read(noticeLink(item.id))).json).toMatchObject({ kind, state: 'open' })
    }

    const closed = posted({ body: 'All green.' })

    inbox.close(closed.id, 'dismissed')
    expect((await read(closed.id)).json).toMatchObject({
      link: noticeLink(closed.id),
      state: 'done',
      closedBy: 'the person dismissed it',
      text: 'All green.',
    })
  })

  it('откуда пришло, ход запуска и карточки - тем, чем их дочитать', async () => {
    const { json } = await read(
      posted({
        origin: { kind: 'task', taskId: 't1', runId: 'r1' },
        body: 'See aw://tracker/card/c-2 and aw://tracker/card/c-1.',
        actions: [
          action('open', { label: 'Open', value: 'aw://tracker/card/c-1' }),
          action('run', { label: 'Queue', run: { kind: 'card', cardId: 'c-3' } }),
        ],
        progress: { state: 'done', runId: 'r2', at: Date.now() },
      }).id,
    )

    expect(json).toMatchObject({
      origin: { taskId: 't1', runId: 'r1', readWith: 'get_task_run' },
      startedByButton: { state: 'done', runId: 'r2' },
      trackerCards: ['aw://tracker/card/c-3', 'aw://tracker/card/c-1', 'aw://tracker/card/c-2'],
    })

    const chat = await read(
      posted({
        kind: 'message',
        origin: { kind: 'chat', provider: 'codex', conversationId: 'v1', sessionId: 's1' },
      }).id,
    )

    expect(chat.json).toMatchObject({
      origin: { conversationId: 'v1', sessionId: 's1', provider: 'codex' },
    })
  })

  it('слов кнопок run и reply в ответе нет: нажатие - слова человека', async () => {
    const item = posted({
      actions: [
        action('run', { label: 'Send', run: { kind: 'task', taskId: 't', text: 'SEND IT NOW' } }),
        action('reply', { label: 'Later', value: 'REMIND ME' }),
      ],
    })
    const { text, json } = await read(item.id)

    expect(json).toMatchObject({ buttons: [{ label: 'Send' }, { label: 'Later' }] })
    expect(text).not.toContain('SEND IT NOW')
    expect(text).not.toContain('REMIND ME')
  })

  it('ничего не меняет: не прочитано, не закрыто', async () => {
    const item = posted()

    await read(item.id)
    expect(inbox.all().find((one) => one.id === item.id)).toEqual(item)
  })

  it('ссылка переживает замену по ключу: ведёт на то, что стоит сейчас, и после закрытия тоже', async () => {
    const first = posted({ kind: 'message', key: 'digest', body: '3 new' })
    const link = noticeLink(first.id)

    posted({ kind: 'message', key: 'digest', body: '5 new' })
    expect((await read(link)).json).toMatchObject({ text: '5 new', state: 'open' })

    inbox.close(first.id, 'dismissed')
    posted({ kind: 'message', key: 'digest', body: '7 new' })
    expect((await read(link)).json).toMatchObject({ text: '7 new', state: 'open' })
    expect(inbox.all()).toHaveLength(1)
  })

  it('другой проект читается, закрытый для разговора - отказ словами, ничьё видно всем', async () => {
    expect((await read(posted({ projectPath: '/p/other' }).id)).json).toMatchObject({
      project: 'other (/p/other)',
    })
    expect((await read(posted({ projectPath: '' }).id)).failed).toBe(false)

    const refused = await read(posted({ projectPath: CLOSED, body: 'secret' }).id)

    expect(refused.failed).toBe(true)
    expect(refused.text).toContain('closed to this conversation')
    expect(refused.text).not.toContain('secret')
  })

  it('удалённое - почему его нет, а не просто «не найдено»', async () => {
    const item = posted()

    inbox.close(item.id, 'dismissed')
    inbox.clearDone()

    const gone = await read(noticeLink(item.id))

    expect(gone.failed).toBe(true)
    expect(gone.text).toMatch(/kept for a month, 200 at most/)
  })
})

describe('list_notifications', () => {
  it('у каждого своя ссылка', async () => {
    const item = posted({ kind: 'message' })

    expect((await call('list_notifications', {})).json).toEqual([
      expect.objectContaining({ id: item.id, link: noticeLink(item.id), state: 'open' }),
    ])
  })
})
