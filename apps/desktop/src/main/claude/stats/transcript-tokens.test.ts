import { mkdir, utimes, mkdtemp, writeFile, appendFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, expect, describe } from 'vitest'

import { homeKeyOf } from './edit-lines'
import { StatsLedger } from './stats-ledger'
import { HOUR_MS } from './stats.constants'
import { lineTokens } from './transcript-answers'
import { TranscriptTokens } from './transcript-tokens'

const NOW = Date.parse('2026-10-19T15:00:00')

const answer = (id: string, request: string, at: string, output: number) =>
  JSON.stringify({
    type: 'assistant',
    timestamp: at,
    requestId: request,
    message: {
      id,
      usage: { input_tokens: 10, output_tokens: output, cache_read_input_tokens: 100 },
    },
  })

const setup = async () => {
  const root = await mkdtemp(join(tmpdir(), 'transcript-tokens-'))
  const ledger = await StatsLedger.load(join(root, 'statistics.json'), {
    onChange: () => undefined,
    now: () => NOW,
  })
  const projects = join(root, 'projects')

  await mkdir(join(projects, '-p-a'), { recursive: true })

  return {
    ledger,
    projects,
    tokens: new TranscriptTokens(
      ledger,
      () => Promise.resolve(projects),
      () => NOW,
    ),
  }
}

describe('токены из транскриптов', () => {
  it('расход ответа - вход, выход и кэш; не ответ модели - ничего', () => {
    expect(lineTokens(answer('m1', 'r1', '2026-10-19T10:00:00', 5))?.tokens).toBe(115)
    expect(lineTokens('{"type":"user","message":{"content":"usage"}}')).toBeNull()
    expect(lineTokens('not json "usage" "assistant"')).toBeNull()
  })

  it('ответ из нескольких строк и копий - раз, по наибольшему, в час самой ранней копии', async () => {
    const { ledger, projects, tokens } = await setup()
    const file = join(projects, '-p-a', 's.jsonl')

    await writeFile(
      file,
      [
        answer('m1', 'r1', '2026-10-19T10:59:59', 5),
        answer('m1', 'r1', '2026-10-19T11:02:00', 50),
        answer('m0', 'r0', '2026-10-18T23:59:00', 999),
        '',
      ].join('\n'),
    )
    // Копия ответа в форке: тот же ответ - не второй.
    await writeFile(
      join(projects, '-p-a', 'fork.jsonl'),
      `${answer('m1', 'r1', '2026-10-19T11:00:00', 50)}\n`,
    )

    expect(await tokens.count()).toBe(160)

    const hours = ledger.read((book) => book.tokens.get(homeKeyOf(projects))?.hours)

    expect(hours?.get(Math.floor(Date.parse('2026-10-19T10:59:59') / HOUR_MS))).toBe(160)

    // Дописанное дочитывается с места остановки, недописанная строка ждёт.
    await appendFile(file, `${answer('m2', 'r2', '2026-10-19T11:30:00', 1)}\n{"usage"`)
    expect(await tokens.count()).toBe(160 + 111)
  })

  it('первое чтение берёт и старые транскрипты; книга помнит их после удаления', async () => {
    const { ledger, projects, tokens } = await setup()
    const old = join(projects, '-p-a', 'old.jsonl')
    const month = new Date('2026-09-01T12:00:00')

    await writeFile(old, `${answer('m9', 'r9', '2026-09-01T09:00:00', 890)}\n`)
    await utimes(old, month, month)

    expect(tokens.isReading).toBe(false)
    expect(await tokens.count()).toBe(0)

    const home = ledger.read((book) => book.tokens.get(homeKeyOf(projects)))

    expect(home?.readAt).toBe(NOW)
    expect([...(home?.hours.values() ?? [])]).toEqual([1000])
  })
})
