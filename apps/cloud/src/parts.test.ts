import { randomBytes } from 'node:crypto'

import { it, expect, describe } from 'vitest'

import { MAX_PART_BYTES, MAX_DELETE_PARTS } from '@agentic-workstation/cloud-protocol/api'
import type { CloudAccount } from '@agentic-workstation/cloud-protocol/node-account'
import { accountOf } from '@agentic-workstation/cloud-protocol/node-account'
import { openBytes, sealBytes } from '@agentic-workstation/cloud-protocol/node-seal'

import {
  fresh,
  sleep,
  laptop,
  desktop,
  partPath,
  stranger,
  useCloud,
} from './__fixtures__/cloud-harness.ts'

const cloud = useCloud()
const { start, call, raw, push, pull, putPart, getPart, partFiles, deleteParts } = cloud

const PART = 'file-0001.0'
const OTHER = 'file-0002.0'

/** Аккаунт заводится только записью: части кладёт тот, у кого уже есть доска. */
const withAccount = async (...accounts: CloudAccount[]) => {
  for (const account of accounts)
    expect((await push(account, fresh(account, 1, 1))).status).toBe(200)
}

describe('облако: часть файла туда и обратно', () => {
  it('отдаёт те же байты как есть, без кэша; второй компьютер открывает своим ключом', async () => {
    await start()
    await withAccount(laptop)

    const file = randomBytes(300_000)
    const sealed = sealBytes(laptop.sealKey, PART, file)

    expect(await putPart(laptop, PART, sealed)).toMatchObject({
      status: 200,
      json: { id: PART, size: sealed.length },
    })

    const got = await getPart(desktop, PART)

    expect(got.status).toBe(200)
    expect(got.bytes.equals(sealed)).toBe(true)
    expect(Object.fromEntries(got.headers)).toMatchObject({
      'content-type': 'application/octet-stream',
      'content-length': String(sealed.length),
      'x-content-type-options': 'nosniff',
      'cache-control': 'no-store',
    })
    expect(openBytes(desktop.sealKey, PART, got.bytes)?.equals(file)).toBe(true)
    expect(partFiles()).toEqual([cloud.partFileOf(laptop, PART)])
    expect(cloud.partBytesOf(laptop)).toBe(sealed.length)
  })

  it('полная часть протокола проходит, на байт больше - 413: предел у маршрута свой', async () => {
    await start()
    await withAccount(laptop)

    const full = randomBytes(MAX_PART_BYTES)

    expect((await putPart(laptop, PART, full)).status).toBe(200)
    expect((await getPart(laptop, PART)).bytes.equals(full)).toBe(true)
    expect(await putPart(laptop, OTHER, randomBytes(MAX_PART_BYTES + 1))).toMatchObject({
      status: 413,
      json: { error: 'too-large' },
    })
  })

  it('части нет - 404; чужой аккаунт мою часть не читает; без аккаунта - 404 и не заводится', async () => {
    await start()
    await withAccount(laptop, stranger)
    await putPart(laptop, PART, Buffer.from('secret'))

    expect(await getPart(laptop, 'file-0001.1')).toMatchObject({
      status: 404,
      json: { error: 'not-found' },
    })
    expect(await getPart(stranger, PART)).toMatchObject({
      status: 404,
      json: { error: 'not-found' },
    })
    expect((await getPart(accountOf(Buffer.alloc(32, 9)), PART)).status).toBe(404)
    expect(cloud.accountCount()).toBe(2)
  })

  it('часть не трогает записи: версия та же, ждущий забор не просыпается', async () => {
    await start()
    await withAccount(laptop)

    const startedAt = Date.now()
    const waiting = pull(desktop, '?since=1&wait=1')

    await sleep(100)
    expect((await putPart(laptop, PART, Buffer.from('x'))).status).toBe(200)
    expect((await waiting).json).toEqual({ rev: 1, records: [], more: false })
    expect(Date.now() - startedAt).toBeGreaterThanOrEqual(950)
  })
})

describe('облако: часть без права на место', () => {
  it('до первой записи - отказ, на диске пусто, аккаунт не заведён', async () => {
    await start()

    expect(await putPart(laptop, PART, Buffer.alloc(100, 1))).toMatchObject({
      status: 404,
      json: { error: 'not-found', message: 'No such account: push a record first.' },
    })
    expect(partFiles()).toEqual([])
    expect(cloud.accountCount()).toBe(0)

    await withAccount(laptop)
    expect((await putPart(laptop, PART, Buffer.alloc(100, 1))).status).toBe(200)
  })

  it('сверх места частей аккаунта - 507 account-full, ничего не легло', async () => {
    await start({ maxAccountBytes: 1_003_000, coreReserveBytes: 1_000_000 })
    await withAccount(laptop)

    expect((await putPart(laptop, PART, Buffer.alloc(2000, 1))).status).toBe(200)
    expect(await putPart(laptop, OTHER, Buffer.alloc(1001, 2))).toMatchObject({
      status: 507,
      json: { error: 'account-full' },
    })
    expect((await getPart(laptop, OTHER)).status).toBe(404)
    expect(partFiles()).toEqual([cloud.partFileOf(laptop, PART)])
    expect(cloud.partBytesOf(laptop)).toBe(2000)
    // Место записей держится отдельно: файлы его не занимают, и записи у полного файлами идут.
    expect((await push(laptop, fresh(laptop, 2, 5))).status).toBe(200)
    expect((await putPart(laptop, OTHER, Buffer.alloc(1000, 2))).status).toBe(200)
  })

  it('замена части считает место разницей: растёт на разницу, повтор и укорачивание проходят', async () => {
    await start({ maxAccountBytes: 1_003_000, coreReserveBytes: 1_000_000 })
    await withAccount(laptop)
    await putPart(laptop, PART, Buffer.alloc(2000, 1))

    expect((await putPart(laptop, PART, Buffer.alloc(2500, 3))).json).toEqual({
      id: PART,
      size: 2500,
    })
    expect(cloud.partBytesOf(laptop)).toBe(2500)
    expect((await getPart(laptop, PART)).bytes.equals(Buffer.alloc(2500, 3))).toBe(true)
    expect((await putPart(laptop, OTHER, Buffer.alloc(501, 2))).status).toBe(507)
    expect((await putPart(laptop, OTHER, Buffer.alloc(500, 2))).status).toBe(200)

    // Аккаунт полон: повтор той же части и укорачивание его не растят.
    expect((await putPart(laptop, OTHER, Buffer.alloc(500, 4))).status).toBe(200)
    expect((await putPart(laptop, PART, Buffer.alloc(1000, 5))).status).toBe(200)
    expect(cloud.partBytesOf(laptop)).toBe(1500)
    expect(partFiles()).toEqual(
      [cloud.partFileOf(laptop, PART), cloud.partFileOf(laptop, OTHER)].sort(),
    )
  })

  it('диск на исходе - 507 server-full до тела; удаление идёт', async () => {
    await start({ minFreeDiskBytes: Number.MAX_SAFE_INTEGER })

    expect(await putPart(laptop, PART, Buffer.from('x'))).toMatchObject({
      status: 507,
      json: { error: 'server-full' },
    })
    expect((await deleteParts(laptop, [PART])).json).toEqual({ deleted: 0 })
  })

  it('пределы частоты те же, что у записей: запись части - из предела записи с адреса', async () => {
    await start({ trustProxy: true, writesPerMinute: 1 })

    const at = { headers: { 'x-forwarded-for': '203.0.113.5' } }

    expect((await push(laptop, fresh(laptop, 1, 1), at)).status).toBe(200)
    expect(await putPart(laptop, PART, Buffer.from('x'), at)).toMatchObject({
      status: 429,
      json: { error: 'rate-limited' },
    })
    // Чтение - свой предел.
    expect((await getPart(laptop, PART, at)).status).toBe(404)
  })
})

describe('облако: удаление частей', () => {
  it('файл уходит, место свободно; чужая часть с тем же id цела; повтор - не ошибка', async () => {
    await start({ maxAccountBytes: 1_003_000, coreReserveBytes: 1_000_000 })
    await withAccount(laptop, stranger)

    const theirs = Buffer.alloc(2000, 2)

    await putPart(laptop, PART, Buffer.alloc(2000, 1))
    await putPart(stranger, PART, theirs)
    expect((await putPart(laptop, OTHER, Buffer.alloc(2000, 3))).status).toBe(507)

    expect(await deleteParts(laptop, [PART, 'file-0009.0', PART])).toMatchObject({
      status: 200,
      json: { deleted: 1 },
    })
    expect((await getPart(laptop, PART)).status).toBe(404)
    expect(partFiles()).toEqual([cloud.partFileOf(stranger, PART)])
    expect(cloud.partBytesOf(laptop)).toBe(0)
    expect((await getPart(stranger, PART)).bytes.equals(theirs)).toBe(true)
    expect(cloud.partBytesOf(stranger)).toBe(2000)

    expect((await putPart(laptop, OTHER, Buffer.alloc(2000, 3))).status).toBe(200)
    expect((await deleteParts(laptop, [PART])).json).toEqual({ deleted: 0 })
  })

  it('неверное тело удаления - 400', async () => {
    await start()

    const tooMany = Array.from({ length: MAX_DELETE_PARTS + 1 }, (_, n) => `file-0001.${n}`)

    for (const body of ['not json', {}, { ids: [] }, { ids: ['short'] }, { ids: tooMany }]) {
      expect(await call(laptop, 'POST', '/v1/parts/delete', body)).toMatchObject({
        status: 400,
        json: { error: 'bad-request' },
      })
    }
  })
})

describe('облако: неверные запросы частей', () => {
  it('id не по форме - 400, и до тела; пустая часть - 400', async () => {
    await start()
    await withAccount(laptop)

    for (const id of [
      'short.0',
      'file-0001',
      'file-0001.123456',
      '../file-0001.0',
      'file-0001.0/x',
      '.file-0001.0.tmp',
      'file 0001.0',
    ]) {
      expect(await putPart(laptop, id, Buffer.from('x')), id).toMatchObject({
        status: 400,
        json: { error: 'bad-request' },
      })
      expect((await getPart(laptop, id)).status, id).toBe(400)
    }

    expect((await call(laptop, 'GET', '/v1/part')).status).toBe(400)
    expect(await putPart(laptop, PART, Buffer.alloc(0))).toMatchObject({
      status: 400,
      json: { error: 'bad-request' },
    })

    // Тело с неверным id не ждут: отказ приходит, хотя тело так и не отправлено.
    const path = partPath('bad')
    const { reply } = raw('POST', path, {
      'content-length': '1000',
      ...cloud.sign(laptop, 'POST', path, Buffer.alloc(1000)),
    })

    expect(await reply).toMatchObject({ status: 400, json: { error: 'bad-request' } })
    expect(partFiles()).toEqual([])
  })

  it('тело без длины сверх предела части - 413 по ходу чтения; пачке записей предел свой', async () => {
    await start({ maxPartBytes: 1000 })
    await withAccount(laptop)

    expect((await putPart(laptop, PART, Buffer.alloc(1000, 1))).status).toBe(200)
    expect(await putPart(laptop, OTHER, Buffer.alloc(1001, 1))).toMatchObject({
      status: 413,
      json: { error: 'too-large' },
    })

    const bytes = Buffer.alloc(3000, 1)
    const path = partPath(OTHER)
    const { request, reply } = raw('POST', path, {
      'content-type': 'application/octet-stream',
      'transfer-encoding': 'chunked',
      ...cloud.sign(laptop, 'POST', path, bytes),
    })

    request.end(bytes)
    expect(await reply).toMatchObject({ status: 413, json: { error: 'too-large' } })
    expect(partFiles()).toEqual([cloud.partFileOf(laptop, PART)])

    const records = fresh(laptop, 2, 20)

    expect(JSON.stringify({ records }).length).toBeGreaterThan(1000)
    expect((await push(laptop, records)).status).toBe(200)
  })

  it('без подписи, с подменённым телом и с подписью другой части - 401, на диске ничего', async () => {
    await start()
    await withAccount(laptop)

    expect(await putPart(null, PART, Buffer.from('x'))).toMatchObject({
      status: 401,
      json: { error: 'unsigned' },
    })
    expect(await getPart(null, PART)).toMatchObject({ status: 401, json: { error: 'unsigned' } })

    const path = partPath(PART)
    const tampered = await fetch(`${cloud.base}${path}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/octet-stream',
        ...cloud.sign(laptop, 'POST', path, Buffer.from('original')),
      },
      body: new Uint8Array(Buffer.from('tampered')),
    })

    expect(tampered.status).toBe(401)
    expect(await tampered.json()).toMatchObject({ error: 'bad-signature' })
    expect(partFiles()).toEqual([])

    // Подпись к чтению другой части к этой не подходит; удаление без подписи часть не трогает.
    await putPart(laptop, PART, Buffer.from('mine'))

    const signedForOther = cloud.sign(laptop, 'GET', partPath(OTHER), '')

    expect((await fetch(`${cloud.base}${path}`, { headers: signedForOther })).status).toBe(401)
    expect((await call(null, 'POST', '/v1/parts/delete', { ids: [PART] })).status).toBe(401)
    expect((await getPart(laptop, PART)).bytes.toString()).toBe('mine')
  })

  it('чужой метод - 405 со всеми методами адреса в Allow; GET части с телом - 400', async () => {
    await start()

    const wrong = await call(laptop, 'PUT', partPath(PART), 'x')

    expect(wrong).toMatchObject({ status: 405, json: { error: 'method-not-allowed' } })
    expect(wrong.headers.get('allow')).toBe('GET, POST')
    expect((await call(laptop, 'GET', '/v1/parts/delete')).headers.get('allow')).toBe('POST')

    const path = partPath(PART)
    const withBody = raw('GET', path, {
      'content-length': '5',
      ...cloud.sign(laptop, 'GET', path, ''),
    })

    withBody.request.end('hello')
    expect(await withBody.reply).toMatchObject({ status: 400, json: { error: 'bad-request' } })
  })
})
