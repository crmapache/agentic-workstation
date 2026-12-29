import { join } from 'node:path'

import { it, expect, describe, afterEach, beforeEach } from 'vitest'

import type { InboxItem } from '@shared/inbox'

import { InboxLink, InboxAgent } from '../inbox-agent'
import { action, blankItem } from '../inbox-items'
import type { InboxService } from '../inbox-service'
import { JsonFile } from '../../storage/json-file'
import { TaskHarness } from '../../tasks/__fixtures__/task-harness'
import { createNotificationsSource } from '../../connectors/kinds/notifications/notifications-tools'
import type { StoredRatings } from './rating-book'
import { RatingBook, RATINGS_KEPT } from './rating-book'

/**
 * Оценки уведомлений (ADR 0308): что запоминается по пальцу человека и что из этого видит ИИ -
 * через источник коннектора, как его зовёт шлюз.
 */

const harness = new TaskHarness()
const CLOSED = '/p/closed'
let inbox: InboxService

const bookFile = () => new JsonFile<StoredRatings>(join(harness.dir, 'inbox-ratings.json'))

const ratings = () => {
  if (!inbox.ratings) throw new Error('no ratings')

  return inbox.ratings
}

beforeEach(async () => {
  await harness.open()
  ;({ inbox } = await harness.start(() => ({ kind: 'say', text: 'ok' })))
  inbox.ratings = await RatingBook.load(bookFile())
})

afterEach(() => harness.close())

const post = (patch: Partial<InboxItem> = {}) =>
  inbox.post(blankItem({ kind: 'message', title: 'Digest', projectPath: harness.dir, ...patch }))

const itemNow = (id: string) => inbox.all().find((one) => one.id === id)

type Listed = {
  total: number
  handledBefore?: number
  sources: { from: string; taskId?: string; useful: number; notUseful: number }[]
  ratings: { id: string; title: string; rated: string; text: string; handled?: { how: string } }[]
  more?: string
}

const call = async (name: string, args: Record<string, unknown> = {}) => {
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

  return { failed: result.isError === true, text: content?.type === 'text' ? content.text : '' }
}

const list = async (args: Record<string, unknown> = {}) =>
  JSON.parse((await call('list_ratings', args)).text) as Listed

describe('оценка уведомления', () => {
  it('стоит на уведомлении, меняется и снимается; оценённое прочитано', () => {
    const { id } = post()

    inbox.rate(id, 'down')
    expect(itemNow(id)).toMatchObject({ rating: 'down', doneAt: 0 })
    expect(itemNow(id)?.readAt).toBeGreaterThan(0)

    inbox.rate(id, 'up')
    expect(ratings().all()).toHaveLength(1)
    expect(ratings().all()[0]?.item.rating).toBe('up')

    inbox.rate(id, null)
    expect(itemNow(id)?.rating).toBeNull()
    expect(ratings().all()).toEqual([])
  })

  it('закрытое тоже оценивается, а напоминание до срока - нет', () => {
    const closed = post()
    const later = post({ kind: 'reminder', deliverAt: Date.now() + 60_000 })

    inbox.close(closed.id, 'dismissed')
    inbox.rate(closed.id, 'down')
    inbox.rate(later.id, 'down')

    expect(
      ratings()
        .all()
        .map(({ item }) => item.id),
    ).toEqual([closed.id])
    expect(itemNow(later.id)?.rating).toBeNull()
  })

  it('переживает очистку ленты и перезапуск IDE', async () => {
    const { id } = post({ body: 'Nothing new.' })

    inbox.rate(id, 'down')
    inbox.close(id, 'dismissed')
    inbox.clearDone()
    expect(inbox.all()).toEqual([])

    // Запись идёт в фоне: ждём, пока она ляжет на диск.
    await expect
      .poll(async () => (await RatingBook.load(bookFile())).all())
      .toEqual(ratings().all())
    expect(ratings().all()[0]?.item.body).toBe('Nothing new.')
  })

  it('новое содержимое под тем же ключом - снова без оценки, прежняя остаётся в журнале', async () => {
    const first = post({ key: 'digest', body: '3 new' })

    inbox.rate(first.id, 'down')
    post({ key: 'digest', body: '3 new' })
    expect(itemNow(first.id)?.rating).toBe('down')

    // Показы различает время: в одну миллисекунду человек два раза не оценит.
    await new Promise((resolve) => setTimeout(resolve, 5))
    post({ key: 'digest', body: '5 new' })
    expect(itemNow(first.id)?.rating).toBeNull()

    inbox.rate(first.id, 'up')
    expect(
      ratings()
        .all()
        .map(({ item }) => [item.body, item.rating]),
    ).toEqual([
      ['5 new', 'up'],
      ['3 new', 'down'],
    ])
  })

  it('удалённый насовсем разговор забирает и оценки своих уведомлений', () => {
    const mine = post({
      origin: { kind: 'chat', provider: 'claude', conversationId: 'v1', sessionId: 's1' },
    })
    const other = post()

    inbox.rate(mine.id, 'down')
    inbox.rate(other.id, 'down')
    inbox.clearDone()
    inbox.forgetChat({ provider: 'claude', conversationIds: ['v1'], sessionId: 's1' })

    expect(
      ratings()
        .all()
        .map(({ item }) => item.id),
    ).toEqual([other.id])
  })

  it('журнал не растёт без конца: уходят самые старые', () => {
    const item = { ...blankItem({ kind: 'message', title: 'One' }), rating: 'down' as const }

    for (let show = 1; show <= RATINGS_KEPT + 5; show += 1) {
      ratings().note({ ...item, arrivedAt: show }, show)
    }

    expect(ratings().all()).toHaveLength(RATINGS_KEPT)
    expect(ratings().all().at(-1)?.ratedAt).toBe(6)
  })
})

describe('list_ratings и settle_ratings', () => {
  const rated = (rating: 'up' | 'down', patch: Partial<InboxItem> = {}) => {
    const item = post(patch)

    inbox.rate(item.id, rating)

    return item
  }

  it('счёт по тем, кто присылает, - шумные первыми; сами уведомления - новые первыми', async () => {
    const origin = { kind: 'task' as const, taskId: 't1', runId: 'r1' }

    rated('up', { title: 'Reply from Anna', source: 'Mail' })
    rated('down', { title: 'Nothing new', source: 'Watch', origin })
    rated('down', { title: 'Still nothing', source: 'Watch, renamed', origin })

    const listed = await list()

    expect(listed.total).toBe(3)
    expect(listed.sources).toMatchObject([
      { taskId: 't1', useful: 0, notUseful: 2 },
      { from: 'Mail', useful: 1, notUseful: 0 },
    ])
    expect(listed.ratings.map((one) => [one.title, one.rated])).toEqual([
      ['Still nothing', 'not useful'],
      ['Nothing new', 'not useful'],
      ['Reply from Anna', 'useful'],
    ])
    expect((await list({ rated: 'useful' })).ratings).toHaveLength(1)
    expect(await list({ limit: 2 })).toMatchObject({
      total: 3,
      more: expect.stringContaining('offset 2') as string,
    })
    expect((await list({ limit: 2, offset: 2 })).ratings).toHaveLength(1)
  })

  it('разобранное больше не приходит, но видно по просьбе - с тем, что сделано', async () => {
    rated('down', { title: 'Old noise' })

    const [first] = (await list()).ratings
    const how = 'The task now reports only failures.'

    expect((await call('settle_ratings', { ids: [first?.id], how })).failed).toBe(false)
    rated('down', { title: 'New noise' })

    expect(await list()).toMatchObject({
      total: 1,
      handledBefore: 1,
      ratings: [{ title: 'New noise' }],
    })
    expect((await list({ handled: true })).ratings[1]).toMatchObject({
      title: 'Old noise',
      handled: { how },
    })
  })

  it('закрытый для разговора проект не виден и не отмечается', async () => {
    const hidden = rated('down', { projectPath: CLOSED, title: 'Secret' })
    const id = ratings()
      .all()
      .find(({ item }) => item.id === hidden.id)?.id

    expect((await call('list_ratings')).text).not.toContain('Secret')

    const refused = await call('settle_ratings', { ids: [id], how: 'x' })

    expect(refused.failed).toBe(true)
    expect(ratings().all()[0]?.settled).toBeNull()
  })

  it('слов, которые несут кнопки, в ответе нет', async () => {
    rated('down', {
      actions: [
        action('run', { label: 'Send', run: { kind: 'task', taskId: 't', text: 'SEND IT' } }),
      ],
    })

    const { text } = await call('list_ratings')

    expect(text).toContain('"Send"')
    expect(text).not.toContain('SEND IT')
  })

  it('оценка видна и там, где читают само уведомление', async () => {
    const { id } = rated('down')

    expect((await call('get_notification', { notification: id })).text).toContain('not useful')
    expect((await call('list_notifications')).text).toContain('not useful')
  })
})
