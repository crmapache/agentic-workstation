import { it, expect, describe } from 'vitest'

import type { Bucket } from './bucket.ts'
import { signS3 } from './bucket.ts'
import { pathOf } from './part-files.ts'
import { fresh, laptop, useCloud } from './__fixtures__/cloud-harness.ts'

const cloud = useCloud()
const { start, call, putPart, getPart, deleteParts, partFiles } = cloud
const PART = 'file-0001.0'
const DAY = 24 * 60 * 60_000

/** Бакет в памяти: down - не отвечает, hold - держит запись, пока проверка не отпустит. */
const memory = () => {
  const held = new Map<string, Buffer>()
  const state = { down: false, puts: 0, hold: null as Promise<void> | null }
  const bucket: Bucket = {
    put: async (path, bytes) => {
      if (state.down) throw new Error('бакет молчит')

      state.puts += 1
      await state.hold
      held.set(path, bytes)
    },
    get: (path) =>
      state.down ? Promise.reject(new Error('молчит')) : Promise.resolve(held.get(path) ?? null),
    remove: (path) => {
      if (state.down) return Promise.reject(new Error('молчит'))

      held.delete(path)

      return Promise.resolve()
    },
  }

  return { bucket, held, state }
}

const settle = async (bucket: Bucket, patch = {}) => {
  await start(patch, bucket)
  await call(laptop, 'POST', '/v1/push', { records: fresh(laptop, 1, 1) })
}

const until = async (check: () => boolean) => {
  for (let i = 0; i < 200 && !check(); i += 1) await new Promise((next) => setTimeout(next, 10))

  expect(check()).toBe(true)
}

describe('копия частей в бакете', () => {
  it('часть принята диском сразу, следом лежит в бакете; удалённая уходит и оттуда', async () => {
    const { bucket, held } = memory()
    const path = pathOf(laptop.publicKey, PART)

    await settle(bucket)
    expect((await putPart(laptop, PART, Buffer.from('шифр'))).status).toBe(200)
    cloud.mirror()
    await until(() => held.has(path))
    expect(held.get(path)?.toString()).toBe('шифр')

    await deleteParts(laptop, [PART])
    cloud.mirror()
    await until(() => !held.has(path))
    expect((await getPart(laptop, PART)).status).toBe(404)
  })

  it('бакет молчит - запись и чтение идут, а копия догоняет, когда он ожил', async () => {
    const { bucket, held, state } = memory()

    state.down = true
    await settle(bucket)
    expect((await putPart(laptop, PART, Buffer.from('шифр'))).status).toBe(200)
    cloud.mirror()
    expect((await getPart(laptop, PART)).bytes.toString()).toBe('шифр')
    expect(held.size).toBe(0)

    state.down = false
    await until(() => {
      cloud.mirror()

      return held.size === 1
    })
  })

  it('старая скопированная часть с диска уходит, отдаёт её бакет', async () => {
    const { bucket, held } = memory()

    await settle(bucket, { partsLocalDays: 7 })
    await putPart(laptop, PART, Buffer.from('шифр'))
    cloud.mirror()
    await until(() => held.size === 1)
    expect(partFiles()).toHaveLength(1)

    cloud.state.ahead = 8 * DAY
    await until(() => {
      cloud.mirror()

      return partFiles().length === 0
    })
    expect((await getPart(laptop, PART)).bytes.toString()).toBe('шифр')
    // Повтор части после этого снова ложится на диск и снова едет в бакет.
    await putPart(laptop, PART, Buffer.from('новый'))
    expect((await getPart(laptop, PART)).bytes.toString()).toBe('новый')
    await until(() => {
      cloud.mirror()

      return held.get(pathOf(laptop.publicKey, PART))?.toString() === 'новый'
    })
  })

  it('удалили, пока часть шла в бакет, - лишняя копия убирается', async () => {
    const { bucket, held, state } = memory()
    let release = () => {}

    state.hold = new Promise((resolve) => {
      release = resolve
    })
    await settle(bucket)
    await putPart(laptop, PART, Buffer.from('шифр'))
    cloud.mirror()
    await until(() => state.puts === 1)
    await deleteParts(laptop, [PART])
    release()
    await until(() => {
      cloud.mirror()

      return held.size === 0
    })
  })

  it('удалённый аккаунт уходит из бакета целиком', async () => {
    const { bucket, held } = memory()

    await settle(bucket)
    await putPart(laptop, PART, Buffer.from('шифр'))
    await putPart(laptop, 'file-0002.0', Buffer.from('ещё'))
    cloud.mirror()
    await until(() => held.size === 2)
    await call(laptop, 'POST', '/v1/account/delete', {})
    await until(() => {
      cloud.mirror()

      return held.size === 0
    })
  })
})

it('подпись S3 сходится с независимым расчётом', () => {
  // Тот же запрос посчитан по описанию AWS Signature V4 отдельным скриптом на Python.
  const headers = signS3(
    {
      endpoint: 'https://s3.us-east-005.backblazeb2.com',
      region: 'us-east-005',
      bucket: 'demo',
      keyId: 'AKIDEXAMPLE',
      appKey: 'wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY',
    },
    {
      method: 'GET',
      path: '/demo/parts/a/file-0001.0',
      bodyHash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
      now: new Date('2026-12-23T19:00:00Z'),
    },
  )

  expect(headers['x-amz-date']).toBe('20261223T190000Z')
  expect(headers.authorization).toBe(
    'AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE/20261223/us-east-005/s3/aws4_request, SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=75b718d91358f86f95a8b752b5666ced3d20d5dd97f929debfe875733b1bb769',
  )
})
