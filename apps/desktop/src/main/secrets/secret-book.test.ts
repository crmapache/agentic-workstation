import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, expect, describe } from 'vitest'

import { encodeRecord } from '../cloud/sync-records'
import { Vault } from '../storage/vault'
import { SecretBook } from './secret-book'
import type { SecretRecord } from './secret-records'
import { FOLDER_RECORD_KIND } from './secret-records'
import { REVERSING } from './secret-test-kit'

const vaultIn = async () =>
  Vault.load(join(await mkdtemp(join(tmpdir(), 'aw-secret-book-')), 'secrets.vault'), REVERSING)

describe('SecretBook', () => {
  it('a book from before folders pulls the account from the start once', async () => {
    const vault = await vaultIn()

    // Книга версии 1 пропускала папки из облака, а её курсор ушёл за них.
    await vault.set(
      'book',
      JSON.stringify({ version: 1, node: 'n1', account: 'acc', cursor: 42, records: {}, uses: {} }),
    )

    const book = SecretBook.load(vault)

    expect(book.cursor).toBe(0)

    book.cursor = 50
    await book.flush()

    expect(SecretBook.load(vault).cursor).toBe(50)
  })

  it('takes a folder from the cloud as a folder, not as an entry', async () => {
    const book = SecretBook.load(await vaultIn())
    const stamp = '00000000a.0000.othernod'
    const folder: SecretRecord = {
      id: 'f1',
      kind: FOLDER_RECORD_KIND,
      fields: { place: ['home', stamp], name: ['Banks', stamp] },
    }

    book.absorb([{ id: 'f1', rev: 1, text: encodeRecord(folder) }])

    expect(book.folders().map((one) => one.name)).toEqual(['Banks'])
    expect(book.all()).toEqual([])
    expect(book.outgoing()).toEqual([])
  })
})
