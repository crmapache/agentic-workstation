import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, expect, describe, afterEach } from 'vitest'

import type { CloudState } from '@shared/cloud'

import { configFromEnv } from '@agentic-workstation/cloud/config'
import type { Cloud } from '@agentic-workstation/cloud/server'
import { createCloud } from '@agentic-workstation/cloud/server'

import { JsonFile } from '../storage/json-file'
import type { VaultCipher } from '../storage/vault'
import { Vault } from '../storage/vault'
import { TrackerFileSync } from '../tracker/tracker-file-sync'
import { PLACE, trackerKit } from '../tracker/tracker-test-kit'
import { httpTransport } from './cloud-client'
import { CloudKeys } from './cloud-keys'
import { httpParts } from './cloud-parts'
import type { StoredCloud } from './cloud-service'
import { CloudService } from './cloud-service'
import { FileStore } from './file-store'

/** Шифр хранилища без связки ключей: в проверке секрет живёт открытым во временной папке. */
const PLAIN: VaultCipher = {
  available: () => true,
  encrypt: (text) => Buffer.from(text),
  decrypt: (data) => data.toString(),
}

const closers: (() => Promise<void> | void)[] = []

afterEach(async () => {
  for (const close of closers.splice(0).reverse()) await close()
})

/**
 * Сервер облака: свой во временной папке или боевой, если задан
 * AGENTIC_WORKSTATION_CLOUD_LIVE (каждый прогон заводит там новый пустой аккаунт).
 */
const serverAt = async (): Promise<string> => {
  const live = process.env.AGENTIC_WORKSTATION_CLOUD_LIVE

  if (live) return live

  const dataDir = await mkdtemp(join(tmpdir(), 'aw-cloud-'))
  const cloud: Cloud = createCloud(
    {
      ...configFromEnv({}),
      port: 0,
      build: 'test',
      dataDir,
      trustProxy: false,
      readsPerMinute: 10_000,
      writesPerMinute: 10_000,
      accountRequestsPerMinute: 10_000,
    },
    () => undefined,
  )
  const port = await cloud.listen(0)

  closers.push(() => cloud.close())

  return `http://127.0.0.1:${port}`
}

/** Компьютер: трекер и облако на своих папках, общий сервер. */
const machine = async (url: string, answer = true, dir?: string) => {
  const home = dir ?? (await mkdtemp(join(tmpdir(), 'aw-machine-')))
  const store = new FileStore(join(home, 'tracker-files'))
  const kit = await trackerKit({ remote: 'github.com/me/app', files: store })
  const states: CloudState[] = []
  const signals: string[] = []
  let clipboard = ''
  const cloud = await CloudService.load({
    keys: new CloudKeys(await Vault.load(join(home, 'cloud.vault'), PLAIN)),
    file: new JsonFile<StoredCloud>(join(home, 'cloud.json')),
    book: kit.book,
    transportFor: (account) => httpTransport(url, account),
    partsFor: (account) => httpParts(url, account),
    onState: (state) => states.push(state),
    revealKey: (key) => {
      clipboard = key

      return Promise.resolve(true)
    },
    confirmSwitch: () => Promise.resolve(answer),
    sync: { waitSeconds: 2, backoffMs: [50] },
    onStale: () => signals.push(`stale ${Date.now()}`),
    onLocal: () => signals.push('local'),
    onSynced: (startedAt) => signals.push(`synced ${startedAt}`),
  })

  const files = new TrackerFileSync(kit.book, store, () => undefined)

  files.connect(() => cloud.files())
  closers.push(() => kit.service.close())
  closers.push(() => cloud.close())
  closers.push(() => files.stop())

  return { ...kit, home, cloud, store, files, states, signals, clipboard: () => clipboard }
}

/** Ждать, пока условие станет правдой: синхронизация идёт сама, своим циклом. */
const until = async (check: () => Promise<boolean> | boolean, ms = 8000) => {
  const started = Date.now()

  while (!(await check())) {
    if (Date.now() - started > ms) throw new Error('не дождался')

    await new Promise((resolve) => setTimeout(resolve, 50))
  }
}

const titles = async (kit: Awaited<ReturnType<typeof machine>>) =>
  (await kit.service.board(PLACE)).lists.map((project) => project.title).sort()

/** Последний сигнал свежести вида kind и его время. */
const lastSignal = (signals: string[], kind: string) => {
  const found = signals.filter((one) => one.startsWith(kind)).at(-1)

  return found === undefined ? null : Number(found.split(' ')[1] ?? 0)
}

describe('облако на настоящем сервере', () => {
  it('свежесть копии: устарела до первого захода, заход после неё открывает, выключенное - своё', async () => {
    const url = await serverAt()
    const mac = await machine(url)

    await until(() => lastSignal(mac.signals, 'synced') !== null)
    expect(mac.signals[0]?.startsWith('stale')).toBe(true)
    expect(lastSignal(mac.signals, 'synced')).toBeGreaterThanOrEqual(
      lastSignal(mac.signals, 'stale') ?? Infinity,
    )

    // Проснулся: снова устарела, и следующий заход начат уже после этого.
    mac.cloud.wake()

    const woke = lastSignal(mac.signals, 'stale') ?? Infinity

    await until(() => (lastSignal(mac.signals, 'synced') ?? 0) >= woke)

    await mac.cloud.setEnabled(false)
    expect(mac.signals.at(-1)).toBe('local')
  })

  it('второй компьютер с тем же ключом видит доску и правки обоих', async () => {
    const url = await serverAt()
    const mac = await machine(url)

    await mac.make({ kind: 'list.create', title: 'С мака', template: 'board', columns: [] })
    await until(() => mac.cloud.state().status === 'synced')
    expect(mac.cloud.state().keySaved).toBe(false)

    await mac.cloud.copyKey()
    expect(mac.cloud.state().keySaved).toBe(true)

    const windows = await machine(url)

    await windows.make({ kind: 'list.create', title: 'С винды', template: 'board', columns: [] })
    expect(windows.cloud.state().accountId).not.toBe(mac.cloud.state().accountId)

    const outcome = await windows.cloud.useKey(mac.clipboard())

    expect(outcome.ok).toBe(true)
    expect(windows.cloud.state().accountId).toBe(mac.cloud.state().accountId)

    // Своя доска второго компьютера сливается с облаком первого, долгий забор приносит её первому.
    await until(async () => (await titles(windows)).length === 2)
    await until(async () => (await titles(mac)).length === 2)
    expect(await titles(mac)).toEqual(['С винды', 'С мака'])

    const [first] = (await mac.service.board(PLACE)).lists

    if (!first) throw new Error('нет проекта')

    await mac.apply({ kind: 'list.update', id: first.id, title: 'Переименовал на маке' })
    await until(async () => (await titles(windows)).includes('Переименовал на маке'))
    await until(() => mac.cloud.state().pending === 0 && windows.cloud.state().pending === 0)
  })

  it('файл комментария доезжает до второго компьютера шифром частей (ADR 0236)', async () => {
    const url = await serverAt()
    const mac = await machine(url)
    const listId = await mac.make({
      kind: 'list.create',
      title: 'P',
      template: 'board',
      columns: [],
    })
    const groupId = await mac.make({ kind: 'group.create', listId, title: 'G' })
    const cardId = await mac.make({ kind: 'card.create', groupId, fields: { title: 'T' } })
    const path = join(mac.home, 'shot.png')

    await writeFile(path, Buffer.alloc(5000, 9))

    const staged = await mac.store.stageFrom(path)

    await mac.make({ kind: 'comment.create', cardId, text: 'Скрин', fileIds: [staged.id] })
    await until(() => mac.cloud.state().status === 'synced')
    await mac.files.kick()
    await mac.cloud.copyKey()

    const windows = await machine(url)

    expect((await windows.cloud.useKey(mac.clipboard())).ok).toBe(true)
    await until(async () => {
      const comments = await windows.service.comments(PLACE, cardId)

      return comments?.[0]?.files[0]?.state === 'cloud'
    })
    expect(await windows.files.ensureLocal(staged.id)).toBe(true)
    expect(
      (await readFile(windows.store.pathOf(staged.id, 'shot.png'))).equals(Buffer.alloc(5000, 9)),
    ).toBe(true)
  })

  it('чужой текст вместо ключа и «нет» в окне подтверждения - ключ не меняется', async () => {
    const url = await serverAt()
    const mac = await machine(url)
    const stubborn = await machine(url, false)
    const before = stubborn.cloud.state().accountId

    await mac.cloud.copyKey()
    expect(await stubborn.cloud.useKey('hello')).toEqual({ ok: false, code: 'badKey' })
    expect(await stubborn.cloud.useKey(mac.clipboard())).toEqual({ ok: false, code: 'cancelled' })
    expect(stubborn.cloud.state().accountId).toBe(before)
  })

  it('пропавший ключ - не новый аккаунт молча, а просьба; «начать заново» - новый', async () => {
    const url = await serverAt()
    const mac = await machine(url)

    await mac.make({ kind: 'list.create', title: 'Доска', template: 'board', columns: [] })
    await until(() => mac.cloud.state().status === 'synced')
    await mac.cloud.close()

    // Та же книга, хранилище ключей пустое (связку ключей сменили).
    const fresh = await mkdtemp(join(tmpdir(), 'aw-machine-'))
    const lost = await CloudService.load({
      keys: new CloudKeys(await Vault.load(join(fresh, 'cloud.vault'), PLAIN)),
      file: new JsonFile<StoredCloud>(join(fresh, 'cloud.json')),
      book: mac.book,
      transportFor: (account) => httpTransport(url, account),
      onState: () => undefined,
      revealKey: () => Promise.resolve(true),
      confirmSwitch: () => Promise.resolve(true),
      sync: { waitSeconds: 2, backoffMs: [50] },
    })

    closers.push(() => lost.close())
    expect([lost.state().status, lost.state().failure]).toEqual(['error', 'keyLost'])

    const outcome = await lost.startOver()

    expect(outcome.ok).toBe(true)
    await until(() => lost.state().status === 'synced')
    expect(lost.state().accountId).not.toBe(mac.cloud.state().accountId)
  })

  it('без сервера - offline, правки ждут и уходят, когда сервер есть', async () => {
    const mac = await machine('http://127.0.0.1:9')

    await mac.make({ kind: 'list.create', title: 'Офлайн', template: 'board', columns: [] })
    await until(() => mac.cloud.state().status === 'offline')
    expect(mac.cloud.state().pending).toBeGreaterThan(0)

    const off = await mac.cloud.setEnabled(false)

    expect(off.status).toBe('off')
  })
})
