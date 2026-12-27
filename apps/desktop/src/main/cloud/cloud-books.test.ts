import { it, expect, describe } from 'vitest'

import { accountOf } from '@agentic-workstation/cloud-protocol/node-account'
import { openRecord, sealRecord } from '@agentic-workstation/cloud-protocol/node-seal'

import { APP, loginDraft, secretsKit } from '../secrets/secret-test-kit'
import { bookIn } from '../tracker/tracker-test-kit'
import { CloudBooks } from './cloud-books'
import { FakeCloud } from './cloud-fake'
import { CloudSync } from './cloud-sync'

const account = accountOf(Buffer.alloc(32, 7))
const seal = {
  seal: (id: string, text: string) => sealRecord(account.sealKey, id, text),
  open: (id: string, blob: string) => openRecord(account.sealKey, id, blob),
}

/** Компьютер: трекер и хранилище одной синхронизацией с общим облаком. */
const machine = async (cloud: FakeCloud) => {
  const tracker = await bookIn()
  const secrets = await secretsKit()
  const books = new CloudBooks([tracker, secrets.book])
  const sync = new CloudSync({
    collection: books,
    transport: cloud.transport(),
    seal,
    onReport: () => undefined,
  })

  return { tracker, secrets, books, sync }
}

describe('CloudBooks', () => {
  it('a vault entry of one computer comes to the other, the cloud sees only cipher', async () => {
    const cloud = new FakeCloud()
    const mac = await machine(cloud)
    const windows = await machine(cloud)

    await mac.secrets.save(loginDraft())
    await mac.sync.syncOnce()
    await windows.sync.syncOnce()

    const titles = (await windows.secrets.service.view(APP)).entries.map((entry) => entry.title)

    expect(titles).toEqual(['GitHub'])
    expect(windows.secrets.book.all()[0]?.password).toBe('hunter2-Very$ecret')
    expect(windows.tracker.records()).toEqual([])
    expect(mac.books.pending).toBe(0)

    for (const record of cloud.records.values()) {
      expect(Buffer.from(record.blob, 'base64url').toString('utf8')).not.toContain('hunter2')
    }
  })

  it('a folder and the entry in it come to the other computer, the tracker skips them', async () => {
    const cloud = new FakeCloud()
    const mac = await machine(cloud)
    const windows = await machine(cloud)
    const folder = await mac.secrets.service.saveFolder(APP, {
      id: null,
      scope: 'project',
      name: 'Banks',
    })
    const folderId = folder.ok ? folder.id : null

    await mac.secrets.save(loginDraft({ folder: folderId }))
    await mac.sync.syncOnce()
    await windows.sync.syncOnce()

    const view = await windows.secrets.service.view(APP)

    expect(view.folders.map((one) => one.name)).toEqual(['Banks'])
    expect(view.entries.map((entry) => entry.folder)).toEqual([folderId])
    expect(windows.tracker.records()).toEqual([])
  })

  it('the order and the star come to the other computer, next to an edit made there', async () => {
    const cloud = new FakeCloud()
    const mac = await machine(cloud)
    const windows = await machine(cloud)
    const bank = await mac.secrets.save(loginDraft({ title: 'Bank' }))
    const mail = await mac.secrets.save(loginDraft({ title: 'Mail' }))

    await mac.sync.syncOnce()
    await windows.sync.syncOnce()

    // Пока на маке запись несли и отмечали, на втором компьютере ей сменили логин.
    await mac.secrets.service.move(APP, mail, bank)
    await mac.secrets.service.setFavorite(APP, mail, true)
    await windows.secrets.save(
      loginDraft({ id: mail, title: 'Mail', username: 'new@example.org', password: undefined }),
    )

    for (const one of [mac, windows, mac]) await one.sync.syncOnce()

    for (const one of [mac, windows]) {
      const { entries } = await one.secrets.service.view(APP)

      expect(entries.map((entry) => [entry.title, entry.favorite, entry.username])).toEqual([
        ['Mail', true, 'new@example.org'],
        ['Bank', false, 'me@example.org'],
      ])
    }
  })

  it('a new vault on a computer whose tracker synced long ago pulls the account from the start', async () => {
    const cloud = new FakeCloud()
    const first = await machine(cloud)

    await first.secrets.save(loginDraft())
    await first.sync.syncOnce()

    // Второй компьютер жил с облаком только трекером: его курсор уже прошёл запись хранилища.
    const second = await machine(cloud)

    second.tracker.cursor = cloud.rev

    expect(second.books.cursor).toBe(0)

    await second.sync.syncOnce()

    expect(second.secrets.book.all().map((entry) => entry.title)).toEqual(['GitHub'])
    expect(second.tracker.cursor).toBe(cloud.rev)
  })

  it('two books of one account never share a kind of record, and the tracker and vault do not', async () => {
    const tracker = await bookIn()
    const secrets = await secretsKit()

    expect(new CloudBooks([tracker, secrets.book]).kinds).toEqual([
      'space',
      'project',
      'flow',
      'group',
      'card',
      'subtask',
      'comment',
      'file',
      'secret',
      'secret-folder',
    ])
    expect(() => new CloudBooks([tracker, tracker])).toThrow(/space/)
  })

  it('switches to another account only the books that lived in another one', async () => {
    const tracker = await bookIn()
    const secrets = await secretsKit()

    tracker.switchAccount('acc-1')
    await secrets.save(loginDraft())

    const books = new CloudBooks([tracker, secrets.book])

    expect(books.account).toBe('acc-1')

    books.switchAccount('acc-1')

    expect(secrets.book.account).toBe('acc-1')
    expect(tracker.account).toBe('acc-1')
    expect(secrets.book.pending).toBe(1)
  })

  it('a book added later joins the account of the others, they send nothing again', async () => {
    const cloud = new FakeCloud()
    const mac = await machine(cloud)

    mac.tracker.create('space', { name: 'App', key: 'app' })
    mac.tracker.switchAccount('account')
    await mac.sync.syncOnce()

    expect(mac.books.account).toBe('account')
    expect(mac.books.belongsTo('account')).toBe(false)
    mac.books.switchAccount('account')
    expect(mac.books.belongsTo('account')).toBe(true)
    expect(mac.tracker.pending).toBe(0)
  })
})
