import { mkdtemp, readFile, writeFile, appendFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, expect, describe, afterEach } from 'vitest'

import { FILE_PART_BYTES } from '@agentic-workstation/cloud-protocol/api'

import { CloudFault } from '../cloud/cloud-client'
import type { CloudFiles } from '../cloud/cloud-parts'
import { partIdsOf } from '../cloud/file-parts'
import { FileStore, safeFileName } from '../cloud/file-store'
import { uploadedTo } from './tracker-file-parts'
import { TrackerFileSync } from './tracker-file-sync'
import { healOrphans } from './tracker-heal'
import { flagOf } from './tracker-records'
import { PLACE, trackerKit } from './tracker-test-kit'

const DAY = 24 * 60 * 60 * 1000

/** Облако частей в памяти: байты как есть (шифр проверяет протокол); refuse - отказ на id части. */
const fakeParts = () => {
  const parts = new Map<string, Buffer>()
  const puts: string[] = []
  const refuse = new Map<string, CloudFault>()
  const cloud: CloudFiles = {
    put: (id, bytes) => {
      puts.push(id)

      const fault = refuse.get(id)

      if (fault) return Promise.reject(fault)

      parts.set(id, Buffer.from(bytes))

      return Promise.resolve()
    },
    get: (id) => Promise.resolve(parts.get(id) ?? null),
    reserve: () => Promise.resolve(Number.MAX_SAFE_INTEGER),
    remove: (ids) => {
      for (const id of ids) parts.delete(id)

      return Promise.resolve()
    },
  }

  return { parts, puts, refuse, cloud }
}

const kits: { service: { close: () => Promise<void> } }[] = []

afterEach(async () => {
  await Promise.all(kits.splice(0).map((kit) => kit.service.close()))
})

const syncKit = async () => {
  let clock = 10 * DAY
  const dir = await mkdtemp(join(tmpdir(), 'aw-file-sync-'))
  const store = new FileStore(join(dir, 'files'))
  const kit = await trackerKit({ files: store, now: () => clock })

  kits.push(kit)
  kit.book.switchAccount('account-x')

  const projectId = await kit.make({ kind: 'project.create', title: 'P' })
  const flowId = await kit.make({ kind: 'flow.create', projectId, title: 'F' })
  const groupId = await kit.make({ kind: 'group.create', flowId, title: 'G' })
  const cardId = await kit.make({ kind: 'card.create', groupId, fields: { title: 'T' } })
  const cloud = fakeParts()
  let ready = true
  const sync = new TrackerFileSync(
    kit.book,
    store,
    () => undefined,
    () => ready,
    () => clock,
  )
  const attach = async (body: Buffer, name = 'shot.png') => {
    const path = join(dir, name)

    await writeFile(path, body)

    const file = await store.stageFrom(path)
    const id = await kit.make({ kind: 'comment.create', cardId, text: '', fileIds: [file.id] })

    return { fileId: file.id, commentId: id, path }
  }

  kit.service.setFileFacts(() => sync.facts())
  kits.push({ service: { close: () => Promise.resolve(sync.stop()) } })

  return {
    ...kit,
    dir,
    store,
    cloud,
    sync,
    cardId,
    attach,
    setReady: (value: boolean) => (ready = value),
    tick: (ms: number) => (clock += ms),
  }
}

describe('файлы комментариев и облако (ADR 0236)', () => {
  it('своё уходит частями в аккаунт книги; без облака и до сверки ждёт', async () => {
    const kit = await syncKit()
    const body = Buffer.alloc(FILE_PART_BYTES + 10, 7)
    const { fileId } = await kit.attach(body)

    await kit.sync.kick()
    expect(uploadedTo(kit.book.get(fileId)!)).toBe('')

    kit.setReady(false)
    kit.sync.connect(() => kit.cloud.cloud)
    await kit.sync.kick()
    expect(kit.cloud.puts).toEqual([])

    kit.setReady(true)
    await kit.sync.kick()

    expect([...kit.cloud.parts.keys()]).toEqual(partIdsOf(fileId, body.length))
    expect(kit.cloud.parts.get(`${fileId}.1`)?.length).toBe(10)
    expect(uploadedTo(kit.book.get(fileId)!)).toBe('account-x')
    expect((await kit.service.comments(PLACE, kit.cardId))?.[0]?.files[0]).toMatchObject({
      state: 'local',
      uploading: false,
      problem: null,
    })
  })

  it('оборванная отправка продолжается со следующей части, а не с начала', async () => {
    const kit = await syncKit()
    const { fileId } = await kit.attach(Buffer.alloc(FILE_PART_BYTES * 3, 1))

    kit.cloud.refuse.set(`${fileId}.2`, new CloudFault('offline'))
    kit.sync.connect(() => kit.cloud.cloud)
    await kit.sync.kick()
    kit.cloud.refuse.clear()
    kit.cloud.puts.length = 0
    await kit.sync.kick()

    expect(kit.cloud.puts).toEqual([`${fileId}.2`])
    expect(uploadedTo(kit.book.get(fileId)!)).toBe('account-x')
  })

  it('полный аккаунт держит только свой файл: другой уходит, а этот не гоняется по кругу', async () => {
    const kit = await syncKit()
    const big = await kit.attach(Buffer.alloc(FILE_PART_BYTES * 2, 1), 'video.mov')
    const small = await kit.attach(Buffer.from('png'), 'shot.png')

    kit.cloud.refuse.set(`${big.fileId}.1`, new CloudFault('accountFull'))
    kit.sync.connect(() => kit.cloud.cloud)
    await kit.sync.kick()

    expect(uploadedTo(kit.book.get(small.fileId)!)).toBe('account-x')
    expect(uploadedTo(kit.book.get(big.fileId)!)).toBe('')

    const files = (await kit.service.comments(PLACE, kit.cardId))?.flatMap((one) => one.files)

    expect(files?.find((one) => one.id === big.fileId)).toMatchObject({
      uploading: true,
      problem: 'accountFull',
    })

    const before = kit.cloud.puts.length

    await kit.sync.kick()
    await kit.sync.kick()
    expect(kit.cloud.puts.length).toBe(before)

    kit.tick(2 * 60 * 60 * 1000)
    kit.cloud.refuse.clear()
    await kit.sync.kick()
    expect(uploadedTo(kit.book.get(big.fileId)!)).toBe('account-x')
  })

  it('другой компьютер качает файл по первому взгляду и только из своего аккаунта', async () => {
    const kit = await syncKit()
    const { fileId } = await kit.attach(Buffer.from('скриншот'))
    const other = new FileStore(join(kit.dir, 'other'))
    const otherSync = new TrackerFileSync(kit.book, other, () => undefined)

    otherSync.connect(() => kit.cloud.cloud)
    expect(await otherSync.ensureLocal(fileId)).toBe(false)

    kit.sync.connect(() => kit.cloud.cloud)
    await kit.sync.kick()

    expect(await otherSync.ensureLocal(fileId)).toBe(true)
    expect(await readFile(other.pathOf(fileId, 'shot.png'), 'utf8')).toBe('скриншот')
  })

  it('смена аккаунта отправляет свои файлы в новый аккаунт заново', async () => {
    const kit = await syncKit()
    const { fileId } = await kit.attach(Buffer.from('bytes'))

    kit.sync.connect(() => kit.cloud.cloud)
    await kit.sync.kick()
    kit.cloud.parts.clear()
    kit.book.switchAccount('account-y')

    expect((await kit.service.comments(PLACE, kit.cardId))?.[0]?.files[0]).toMatchObject({
      uploading: true,
    })

    await kit.sync.kick()

    expect(uploadedTo(kit.book.get(fileId)!)).toBe('account-y')
    expect([...kit.cloud.parts.keys()]).toEqual([`${fileId}.0`])
  })

  it('удалённый файл уходит из облака и с диска через 30 дней - и не дошедший целиком', async () => {
    const kit = await syncKit()
    const whole = await kit.attach(Buffer.from('old'), 'a.png')
    const broken = await kit.attach(Buffer.alloc(FILE_PART_BYTES * 2, 1), 'b.mov')

    kit.cloud.refuse.set(`${broken.fileId}.1`, new CloudFault('offline'))
    kit.sync.connect(() => kit.cloud.cloud)
    await kit.sync.kick()
    kit.sync.stop()
    await kit.apply({ kind: 'comment.delete', id: whole.commentId })
    await kit.apply({ kind: 'comment.delete', id: broken.commentId })
    kit.tick(29 * DAY)
    await kit.sync.purge()

    expect(kit.cloud.parts.size).toBe(2)

    kit.tick(2 * DAY)
    await kit.sync.purge()

    expect(kit.cloud.parts.size).toBe(0)
    expect(kit.store.has(whole.fileId)).toBe(false)
    expect(flagOf(kit.book.get(broken.fileId)!, 'purged')).toBe(true)
  })

  it('файл, дописанный после того, как его приложили, уходит ровно своим размером', async () => {
    const kit = await syncKit()
    const { fileId } = await kit.attach(Buffer.from('line 1\n'), 'dev.log')

    await appendFile(kit.store.pathOf(fileId, 'dev.log'), 'line 2\n')
    kit.sync.connect(() => kit.cloud.cloud)
    await kit.sync.kick()

    expect(kit.cloud.parts.get(`${fileId}.0`)?.toString()).toBe('line 1\n')
  })

  it('служебная отметка файла не возвращает карточку, удалённую на другом компьютере', async () => {
    const kit = await syncKit()
    const { fileId } = await kit.attach(Buffer.from('x'))

    kit.tick(1000)
    kit.book.write(kit.cardId, { deleted: true })
    kit.tick(1000)
    kit.book.write(fileId, { uploadedTo: 'account-x' })
    healOrphans(kit.book)

    expect(flagOf(kit.book.get(kit.cardId)!, 'deleted')).toBe(true)
  })
})

describe('имя файла (ADR 0236)', () => {
  it('одно правило для всех систем: без знаков, которых не пускает Windows', () => {
    expect(safeFileName('Договор "Альфа"?.pdf')).toBe('Договор _Альфа__.pdf')
    expect(safeFileName('a<b>c|d*e.png')).toBe('a_b_c_d_e.png')
    expect(safeFileName('notes. ')).toBe('notes')
    expect(safeFileName('CON.txt')).toBe('_CON.txt')
    expect(safeFileName('../../etc/passwd')).toBe('passwd')
    expect(safeFileName('...')).toBe('file')
  })
})
