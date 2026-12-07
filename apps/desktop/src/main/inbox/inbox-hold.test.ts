import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, expect, describe } from 'vitest'

import { JsonFile } from '../storage/json-file'
import { action, blankItem } from './inbox-items'
import { InboxService } from './inbox-service'
import type { StoredInbox } from './inbox-service'

const question = () =>
  blankItem({
    kind: 'permission',
    title: 'AI wants to use GitHub · password',
    requestId: 'secret-1',
    actions: [
      action('allow', { id: 'allow-once', value: 'once', primary: true }),
      action('allow', { id: 'allow-chat', value: 'chat' }),
      action('deny'),
    ],
  })

const inboxIn = async () => {
  const dir = await mkdtemp(join(tmpdir(), 'aw-inbox-'))

  return InboxService.load(new JsonFile<StoredInbox>(join(dir, 'inbox.json')), {
    onState: () => undefined,
    onArrived: () => undefined,
  })
}

describe('InboxService.hold', () => {
  it('gives the waiting call the value of the pressed allow and closes the card', async () => {
    const inbox = await inboxIn()
    const answer = inbox.hold(question(), new AbortController().signal)
    const item = inbox.all()[0]!

    await inbox.act({ itemId: item.id, actionId: 'allow-chat', text: '', answers: null })

    expect(await answer).toBe('chat')
    expect(inbox.all()[0]?.doneAt).toBeGreaterThan(0)
  })

  it('deny and the cross answer null', async () => {
    const inbox = await inboxIn()
    const denied = inbox.hold(question(), new AbortController().signal)

    await inbox.act({ itemId: inbox.all()[0]!.id, actionId: 'deny', text: '', answers: null })
    expect(await denied).toBeNull()

    const dismissed = inbox.hold(question(), new AbortController().signal)

    inbox.dismiss([inbox.all()[0]!.id])
    expect(await dismissed).toBeNull()
  })

  it('a cancelled call withdraws its card', async () => {
    const inbox = await inboxIn()
    const controller = new AbortController()
    const answer = inbox.hold(question(), controller.signal)

    controller.abort()

    expect(await answer).toBeNull()
    expect(inbox.all()[0]?.outcome).toBe('withdrawn')
  })
})
