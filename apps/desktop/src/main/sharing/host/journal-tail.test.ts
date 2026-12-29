import { rm, mkdtemp, writeFile, appendFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, expect, describe, afterEach, beforeEach } from 'vitest'

import { ClaudeJournal } from './claude-journal'
import { translator, JournalTail } from './journal-tail'

const FIRST = '11111111-1111-4111-8111-111111111111'

const SECOND = '22222222-2222-4222-8222-222222222222'

let dir = ''

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'aw-journal-'))
})

afterEach(() => rm(dir, { recursive: true, force: true }))

const user = (uuid: string, text: string) =>
  `${JSON.stringify({ type: 'user', uuid, parentUuid: null, message: { content: text } })}\n`

describe('хвост журнала', () => {
  it('отдаёт только новые целые строки и место, докуда прочитал', async () => {
    const file = join(dir, 'a.jsonl')

    await writeFile(file, 'one\ntwo\nthr')

    const tail = new JournalTail(file, 4, (line) => (line === 'skip' ? null : line.toUpperCase()))

    expect(await tail.read()).toEqual([{ text: 'TWO\n', to: 8 }])
    expect(await tail.read()).toEqual([])

    await appendFile(file, 'ee\nskip\n')

    expect(await tail.read()).toEqual([{ text: 'THREE\n', to: 19 }])
  })

  it('строка длиннее куска доезжает целиком', async () => {
    const file = join(dir, 'b.jsonl')
    const long = 'x'.repeat(3 * 1024 * 1024)

    await writeFile(file, `${long}\nend\n`)

    const cuts = await new JournalTail(file, 0, (line) => line).read()

    expect(cuts.map((cut) => cut.text).join('')).toBe(`${long}\nend\n`)
  })

  it('файла ещё нет - пусто, а не сбой', async () => {
    expect(await new JournalTail(join(dir, 'none'), 0, (line) => line).read()).toEqual([])
  })
})

describe('переписка Claude Code', () => {
  it('после /clear едет новая сессия, а пути хозяина - путями гостя', async () => {
    const fileOf = (id: string) => join(dir, `${id}.jsonl`)
    const journal = new ClaudeJournal(
      fileOf,
      FIRST,
      0,
      translator([{ from: '/host/empty', to: '/guest/app' }]),
    )

    await writeFile(fileOf(FIRST), user('a', 'in /host/empty'))
    expect(journal.after({ type: 'assistant' })).toBe(true)
    expect(JSON.stringify(await journal.lines())).toContain('in /guest/app')

    expect(journal.after({ type: 'conversation_reset', new_conversation_id: SECOND })).toBe(true)
    await appendFile(fileOf(FIRST), user('b', 'last words'))
    await writeFile(fileOf(SECOND), user('c', 'fresh'))

    const lines = await journal.lines()

    expect(lines).toMatchObject([{ session_id: FIRST }, { session_id: SECOND }])
    expect(await journal.lines()).toEqual([])
    expect(journal.after({ type: 'stream_event' })).toBe(false)
  })
})
