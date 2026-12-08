import { randomBytes } from 'node:crypto'

import { it, expect, describe } from 'vitest'

import type { SecretDraft } from '@shared/secrets'

import { MAX_BLOB_LENGTH } from '@agentic-workstation/cloud-protocol/api'
import { sealRecord } from '@agentic-workstation/cloud-protocol/node-seal'

import { APP, loginDraft, secretsKit } from './secret-test-kit'

type DraftFields = SecretDraft['fields']

const field = (index: number, value: string): DraftFields[number] => ({
  id: `f${index}`,
  name: `Field ${index}`,
  hidden: true,
  value,
})

const fieldsOf = (count: number, value: (index: number) => string): DraftFields =>
  Array.from({ length: count }, (_, index) => field(index, value(index)))

describe('SecretsService: size of an entry (ADR 0172)', () => {
  it('keeps any number of websites, fields and variables', async () => {
    const kit = await secretsKit()
    const urls = Array.from({ length: 40 }, (_, index) => `https://host-${index}.example.org`)
    const login = await kit.save(loginDraft({ urls, fields: fieldsOf(40, (index) => `v${index}`) }))
    const keys = await kit.save(
      loginDraft({
        kind: 'env',
        urls: [],
        vars: Array.from({ length: 60 }, (_, index) => ({
          id: `v${index}`,
          name: `KEY_${index}`,
          value: `x${index}`,
        })),
      }),
    )

    expect(kit.book.get(login)?.urls).toEqual(urls)
    expect(kit.book.get(login)?.fields).toHaveLength(40)
    expect(kit.book.get(keys)?.vars).toHaveLength(60)
  })

  it('measures the entry in bytes: Cyrillic that a character count would pass is refused', async () => {
    const kit = await secretsKit()
    // 56 864 знака, но 113 728 байт: шифр с ними облако бы не приняло.
    const draft = loginDraft({
      note: 'ж'.repeat(20_000),
      fields: fieldsOf(9, () => 'ж'.repeat(4_096)),
    })

    expect(await kit.service.save(APP, draft)).toEqual({ ok: false, code: 'tooLong' })
  })

  it('the largest entry it accepts still fits one cloud cipher, a byte more is refused', async () => {
    const kit = await secretsKit()
    const draftWith = (fields: DraftFields) => loginDraft({ note: 'ж'.repeat(20_000), fields })
    const id = await kit.save(draftWith([]))
    const fits = async (fields: DraftFields) =>
      (await kit.service.save(APP, { ...draftWith(fields), id })).ok
    const full: DraftFields = []
    const tail = (length: number) => [...full, field(full.length, 'x'.repeat(length))]

    while (await fits(tail(4_096))) full.push(field(full.length, 'x'.repeat(4_096)))

    // Длина последнего поля: low влезает, high уже нет.
    let low = 0
    let high = 4_096

    while (high - low > 1) {
      const middle = Math.floor((low + high) / 2)

      if (await fits(tail(middle))) low = middle
      else high = middle
    }

    expect(await fits(tail(low))).toBe(true)

    const text = kit.book.outgoing().find((record) => record.id === id)?.text ?? ''
    const blob = sealRecord(randomBytes(32), id, text)

    expect(blob.length).toBeLessThanOrEqual(MAX_BLOB_LENGTH)
    // Запас под рамку записи не съедает потолок: запись почти во весь шифр.
    expect(blob.length).toBeGreaterThan(MAX_BLOB_LENGTH - 4_096)
    expect(await fits(tail(low + 1))).toBe(false)
  })
})
