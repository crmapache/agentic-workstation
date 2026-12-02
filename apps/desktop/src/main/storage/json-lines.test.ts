import { rm, lstat, mkdtemp, readdir, symlink, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, expect, describe, afterEach, beforeEach } from 'vitest'

import { dropJsonLines } from './json-lines'

let dir = ''

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'aw-json-lines-'))
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

const lines = (...records: unknown[]) => `${records.map((one) => JSON.stringify(one)).join('\n')}\n`

describe('строки сессии из общего журнала', () => {
  it('уходят только строки сессии, остальные стоят как были', async () => {
    const file = join(dir, 'history.jsonl')

    await writeFile(
      file,
      lines(
        { sessionId: 'a', display: 'secret' },
        { sessionId: 'b', display: 'keep' },
        { sessionId: 'a', display: 'secret again' },
        { display: 'mentions a only in text' },
      ),
    )

    expect(await dropJsonLines(file, 'a', (record) => record['sessionId'] === 'a')).toBe(true)
    expect(await readFile(file, 'utf8')).toBe(
      lines({ sessionId: 'b', display: 'keep' }, { display: 'mentions a only in text' }),
    )
    // Временных файлов рядом не остаётся.
    expect(await readdir(dir)).toEqual(['history.jsonl'])
  })

  it('журнала нет или сессии в нём нет - чистить нечего, файл не трогается', async () => {
    expect(await dropJsonLines(join(dir, 'none.jsonl'), 'a', () => true)).toBe(true)

    const file = join(dir, 'index.jsonl')
    const text = lines({ sessionId: 'b' })

    await writeFile(file, text)

    expect(await dropJsonLines(file, 'a', (record) => record['sessionId'] === 'a')).toBe(true)
    expect(await readFile(file, 'utf8')).toBe(text)
  })

  it('битая строка с тем же словом остаётся: чужое не угадываем', async () => {
    const file = join(dir, 'index.jsonl')

    await writeFile(file, `{"sessionId":"a"\n${JSON.stringify({ sessionId: 'a' })}\n`)

    expect(await dropJsonLines(file, 'a', (record) => record['sessionId'] === 'a')).toBe(true)
    expect(await readFile(file, 'utf8')).toBe('{"sessionId":"a"\n')
  })

  it('ссылка остаётся ссылкой: переписывается файл, на который она указывает', async () => {
    const target = join(dir, 'shared.jsonl')
    const link = join(dir, 'linked.jsonl')

    await writeFile(target, lines({ session_id: 'a' }, { session_id: 'b' }))
    await symlink(target, link)

    expect(await dropJsonLines(link, 'a', (record) => record['session_id'] === 'a')).toBe(true)
    expect((await lstat(link)).isSymbolicLink()).toBe(true)
    expect(await readFile(target, 'utf8')).toBe(lines({ session_id: 'b' }))
  })
})
