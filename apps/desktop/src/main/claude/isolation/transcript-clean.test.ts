import { rm, mkdir, mkdtemp, readdir, readFile, realpath, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, vi, expect, describe, afterEach, beforeEach } from 'vitest'

import { projectSlug } from '../history/transcript-paths'
import { CleanBook } from '../../project-harness/clean-book'
import type { StoredCleanBook } from '../../project-harness/clean-book'
import { JsonFile } from '../../storage/json-file'
import { TranscriptCleaner } from './transcript-clean'
import { isConversationLine, withoutForeignText } from './transcript-context'

/** Очистка транскриптов (ADR 0319): уходит харнес прошлых запусков, разговор остаётся. */

const shell = vi.hoisted(() => ({ home: '' }))

vi.mock('../../process/shell-env', () => ({
  loginShellEnv: () => Promise.resolve({ HOME: shell.home }),
}))

let dir = ''

beforeEach(async () => {
  dir = await realpath(await mkdtemp(join(tmpdir(), 'aw-clean-')))
  shell.home = dir
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

const attachment = (uuid: string, parentUuid: string | null, type: string) => ({
  type: 'attachment',
  uuid,
  parentUuid,
  attachment: { type, content: `harness of ${type}` },
})

const LINES = [
  attachment('a', null, 'hook_success'),
  { type: 'user', uuid: 'b', parentUuid: 'a', message: { role: 'user', content: 'hello' } },
  attachment('c', 'b', 'instructions'),
  attachment('d', 'c', 'skill_listing'),
  { type: 'api-request-blob', message: 'harness of api' },
  { type: 'file-history-snapshot', messageId: 'b' },
  { type: 'assistant', uuid: 'e', parentUuid: 'd', message: { role: 'assistant', content: [] } },
  attachment('f', 'e', 'queued_command'),
  { type: 'line-of-the-future', text: 'harness of tomorrow' },
]

describe('строки транскрипта', () => {
  it('остаются слова, правки файлов и очередь; контекст и незнакомое - нет', () => {
    expect(LINES.filter(isConversationLine).map((line) => line.type)).toEqual([
      'user',
      'file-history-snapshot',
      'assistant',
      'attachment',
    ])
  })

  it('тело личного скилла и слова хука уходят, проектный скилл и картинка остаются', () => {
    const clean = withoutForeignText(['/work/app', '/data/ide-skills'])
    const meta = (text: string, extra: object = {}) =>
      clean({
        type: 'user',
        isMeta: true,
        turnCompanion: true,
        message: { role: 'user', content: [{ type: 'text', text }] },
        ...extra,
      })
    const textOf = (entry: Record<string, unknown>) => JSON.stringify(entry['message'])

    expect(
      textOf(meta('Base directory for this skill: /home/me/.claude/skills/x\n\nSECRET')),
    ).not.toMatch(/SECRET/)
    expect(textOf(meta('Body of a personal command'))).not.toMatch(/personal/)
    expect(textOf(meta('Stop hook feedback: SECRET', { turnCompanion: false }))).not.toMatch(
      /SECRET/,
    )
    expect(
      textOf(meta('Base directory for this skill: /work/app/.claude/skills/x\n\nOURS')),
    ).toMatch(/OURS/)
    expect(
      textOf(meta('Base directory for this skill: /data/ide-skills/.claude/skills/c\n\nIDE')),
    ).toMatch(/IDE/)
    expect(textOf(meta('Base directory for this skill: /work/app-other/x\n\nSECRET'))).not.toMatch(
      /SECRET/,
    )
    expect(textOf(meta('[Image: original 10x10]'))).toMatch(/Image/)
    // Слова человека не трогаются никогда.
    expect(
      textOf(
        clean({ type: 'user', message: { role: 'user', content: 'Stop hook feedback: mine' } }),
      ),
    ).toMatch(/mine/)
  })
})

describe('транскрипт на диске', () => {
  const place = () => ({ cwd: '/work/app', root: '/work/app', dataDir: join(dir, 'data') })
  const folder = () => join(dir, '.claude', 'projects', projectSlug('/work/app'))
  const write = async (name: string) => {
    const file = join(folder(), name)

    await mkdir(join(file, '..'), { recursive: true })
    await writeFile(file, `${LINES.map((line) => JSON.stringify(line)).join('\n')}\n`, {
      mode: 0o600,
    })

    return file
  }
  const read = async (file: string) =>
    (await readFile(file, 'utf8'))
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line) as Record<string, unknown>)
  const cleaner = async () =>
    new TranscriptCleaner(
      await CleanBook.load(new JsonFile<StoredCleanBook>(join(dir, 'book.json'))),
    )

  it('перед продолжением чистятся разговор и его субагенты, ссылки строк целы', async () => {
    const transcript = await write('s1.jsonl')
    const agent = await write('s1/subagents/agent-1.jsonl')
    const clean = await cleaner()

    await clean.beforeResume('s1', place())

    for (const file of [transcript, agent]) {
      expect(await readFile(file, 'utf8')).not.toContain('harness of hook_success')
    }
    expect((await read(transcript)).map((line) => [line['uuid'], line['parentUuid']])).toEqual([
      ['b', null],
      [undefined, undefined],
      ['e', 'b'],
      ['f', 'e'],
    ])
    expect((await readdir(folder())).sort()).toEqual(['s1', 's1.jsonl'])
  })

  it('уже чистый журнал не переписывается: кэш запроса у модели цел', async () => {
    const transcript = await write('s1.jsonl')
    const clean = await cleaner()

    await clean.afterExit('s1', '/work/app')
    await clean.beforeResume('s1', place())

    expect(await readFile(transcript, 'utf8')).toContain('harness of hook_success')
  })

  it('форк идёт от копии: источник не тронут, точка - на ближайшей оставшейся строке', async () => {
    const transcript = await write('s1.jsonl')
    const before = await readFile(transcript, 'utf8')
    const { fork, done } = await (
      await cleaner()
    ).beforeFork({ sourceSessionId: 's1', at: 'd' }, place())

    expect(await readFile(transcript, 'utf8')).toBe(before)
    expect(fork.at).toBe('b')
    expect(await readFile(fork.sourceSessionId, 'utf8')).not.toContain('harness of instructions')

    await done()
    await expect(readFile(fork.sourceSessionId)).rejects.toThrow()
  })

  it('источник форка пропал - отказ с причиной', async () => {
    await expect(
      (await cleaner()).beforeFork({ sourceSessionId: 'gone', at: 'x' }, place()),
    ).rejects.toMatchObject({ code: 'journal' })
  })
})
