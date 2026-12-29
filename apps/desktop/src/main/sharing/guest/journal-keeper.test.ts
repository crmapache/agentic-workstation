import type { appendFile } from 'node:fs/promises'
import { rm, mkdtemp, readFile, appendFile as append } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, expect, afterEach, beforeEach } from 'vitest'

import { JournalBook } from './journal-book'
import { JournalKeeper } from './journal-keeper'

let dir = ''

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'aw-keeper-'))
})

afterEach(() => rm(dir, { recursive: true, force: true }))

it('кусок не лёг на диск - он ждёт, и отметка сверки за него не уходит', async () => {
  const book = new JournalBook(join(dir, 'marks'))
  const file = join(dir, 'chat', 's.jsonl')
  let failures = 1
  const flaky = (async (path: string, text: string) => {
    if (failures > 0) {
      failures -= 1
      // Диск кончился посреди строки.
      await append(path, text.slice(0, 2))
      throw new Error('ENOSPC')
    }

    await append(path, text)
  }) as typeof appendFile
  const keeper = new JournalKeeper(book, 'key', flaky)

  keeper.keep({ session: 's', file, text: 'one\n', host: 4 })
  await new Promise((resolve) => setTimeout(resolve, 20))
  expect(await book.known('s', 'key', file)).toBeNull()
  expect(await readFile(file, 'utf8')).toBe('')

  keeper.keep({ session: 's', file, text: 'two\n', host: 8 })
  await keeper.done()
  expect(await readFile(file, 'utf8')).toBe('one\ntwo\n')
  expect(await book.known('s', 'key', file)).toBe(8)
  // Разговор пошёл без этого хозяина - журнал ему нужен целиком.
  await append(file, 'own turn\n')
  expect(await book.known('s', 'key', file)).toBeNull()
  expect(await book.known('s', 'other', file)).toBeNull()
})
