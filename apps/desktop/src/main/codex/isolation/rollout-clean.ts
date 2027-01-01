import { randomUUID } from 'node:crypto'
import { rm, open, rename, readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { zstdDecompress } from 'node:zlib'

import type { CleanBook } from '../../project-harness/clean-book'
import { orRefuse } from '../../project-harness/harness-refusal'
import { readLinesFrom } from '../../claude/history/transcript-lines'
import { baseThreadOf, cleanRolloutEntry } from './rollout-context'

const unpack = promisify(zstdDecompress)

const PACKED = '.zst'
const THREAD_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

/** Первая строка журнала несёт базовые указания модели - десятки килобайт, но не мегабайт. */
const HEAD_BYTES = 1024 * 1024

/** Форк форка форка: глубже цепочек начала не бывает, а кольцо в битом журнале - бывает. */
const CHAIN_MAX = 32

/** Журнал потока в общей папке: обычный или сжатый; нет - null. */
const findRollout = async (home: string, threadId: string): Promise<string | null> => {
  for (const folder of ['sessions', 'archived_sessions']) {
    const names = await readdir(join(home, folder), { recursive: true }).catch(() => [])
    const found = ['', PACKED]
      .map((tail) => names.find((name) => name.endsWith(`-${threadId}.jsonl${tail}`)))
      .find((name) => name !== undefined)

    if (found) return join(home, folder, found)
  }

  return null
}

/** Сжатый журнал - обычным, как делает сам Codex, прежде чем дописать в него. */
const unpacked = async (file: string): Promise<string> => {
  if (!file.endsWith(PACKED)) return file

  const plain = file.slice(0, -PACKED.length)
  const temporary = `${plain}.${randomUUID()}.tmp`

  await writeFile(temporary, await unpack(await readFile(file)), { mode: 0o600 })
  await rename(temporary, plain)
  await rm(file, { force: true })

  return plain
}

const parse = (line: string): unknown => {
  try {
    return JSON.parse(line)
  } catch {
    return null
  }
}

/**
 * Строки журнала чистятся на своём месте и той же длины: форки ссылаются на начало чужого журнала
 * смещением в байтах, и база истории Codex - тоже. Поэтому и без замены файла: источник форка может
 * в эту секунду дописывать живой процесс. Ответ - от чьего потока журнал ответвлён.
 */
const cleanInPlace = async (file: string): Promise<string | null> => {
  const changes: { at: number; bytes: Buffer }[] = []
  let base: string | null = null
  let at = 0

  await readLinesFrom(file, 0, (line) => {
    const size = Buffer.byteLength(line)
    const entry = parse(line)
    const clean = cleanRolloutEntry(entry)

    base ??= baseThreadOf(entry)

    if (clean) {
      const text = JSON.stringify(clean)
      const spare = size - Buffer.byteLength(text)

      if (spare < 0) throw new Error(`a line of ${file} does not fit its place`)

      changes.push({ at, bytes: Buffer.from(text + ' '.repeat(spare)) })
    }

    at += size + 1
  })

  if (changes.length === 0) return base

  const handle = await open(file, 'r+')

  try {
    for (const change of changes)
      await handle.write(change.bytes, 0, change.bytes.length, change.at)
    await handle.sync()
  } finally {
    await handle.close()
  }

  return base
}

/** Очистка журналов потоков Codex для проекта «только проектный харнес». */
export class RolloutCleaner {
  constructor(private readonly book: CleanBook) {}

  /** Потоки, которые сейчас продолжат или ответвят, и всё, от чего они ответвлены. */
  before(home: string, threadIds: readonly string[]): Promise<void> {
    return orRefuse('journal', async () => {
      for (const threadId of threadIds) await this.cleanChain(home, threadId)
    })
  }

  /** Процесс без личного слоя кончился: его потоки дописаны уже чистыми. */
  async after(home: string, threadIds: readonly string[]): Promise<void> {
    for (const threadId of threadIds) {
      const file = await findRollout(home, threadId)

      if (file) await this.book.note(file)
    }
  }

  private async cleanChain(home: string, first: string): Promise<void> {
    let threadId: string | null = first

    for (let depth = 0; threadId && THREAD_ID.test(threadId) && depth < CHAIN_MAX; depth += 1) {
      const found = await findRollout(home, threadId)

      if (!found) return

      const file = await unpacked(found)
      const isClean = await this.book.isClean(file)

      threadId = isClean ? await baseIn(file) : await cleanInPlace(file)
      if (!isClean) await this.book.note(file)
    }
  }
}

/** Ссылка на начало - в первой строке журнала: чистый журнал целиком ради неё не читается. */
const baseIn = async (file: string): Promise<string | null> => {
  const handle = await open(file, 'r')

  try {
    const head = Buffer.alloc(HEAD_BYTES)
    const { bytesRead } = await handle.read(head, 0, head.length, 0)
    const text = head.subarray(0, bytesRead).toString('utf8')

    return baseThreadOf(parse(text.slice(0, text.indexOf('\n'))))
  } finally {
    await handle.close()
  }
}
