import { it, expect, describe } from 'vitest'

import type { FeedItem } from '@shared/claude-feed'

import { scrubPrivate } from './diagnostics-log'
import { buildFeedbackReport } from './feedback-report'
import { REPORT_MAX_CHARS } from './feedback.constants'

const FACTS = { home: '/Users/maksim', user: 'maksim' }
const scrub = (text: string) => scrubPrivate(text, FACTS)

const SECRET = 'TOP-SECRET-PROMPT'
const PATH = '/Users/maksim/work/private-client/src/payroll.ts'
const ENVIRONMENT = ['Amazing IDE 0.3.0', 'Electron 43.0.0 (Chromium 140)', 'macOS 15.4 - arm64']

const base = { parentToolUseId: null }

/** Лента, где секрет и путь лежат во всех полях, куда их может положить разговор. */
const conversation: FeedItem[] = [
  {
    ...base,
    id: 'u1',
    kind: 'user',
    text: `${SECRET} about ${PATH}`,
    time: 1_000,
    images: [],
    steering: false,
  },
  { ...base, id: 't1', kind: 'thinking', text: SECRET, streaming: false, tokens: 120 },
  {
    ...base,
    id: 'tool1',
    kind: 'tool',
    name: 'Read',
    input: { file_path: PATH, note: SECRET },
    status: 'done',
    result: { text: `${SECRET} file body`, isError: false, truncated: false },
    startedAt: 2_000,
    endedAt: 2_500,
    closedReason: null,
  },
  {
    id: 'tool2',
    parentToolUseId: 'tool1',
    kind: 'tool',
    name: 'Bash',
    input: { command: `cat ${PATH} # ${SECRET}` },
    status: 'error',
    result: { text: SECRET, isError: true, truncated: false },
    startedAt: 3_000,
    endedAt: 0,
    closedReason: null,
  },
  { ...base, id: 'a1', kind: 'assistant', text: `${SECRET}!`, streaming: false },
  { ...base, id: 'n1', kind: 'notice', code: 'forked', detail: SECRET, replayed: false },
  {
    ...base,
    id: 'n2',
    kind: 'notice',
    code: 'cli-error',
    detail: `failed to read ${PATH}`,
    replayed: false,
  },
  {
    ...base,
    id: 's1',
    kind: 'shell',
    command: `rm -rf ${PATH} ${SECRET}`,
    status: 'done',
    stdout: SECRET,
    stderr: '',
    exitCode: 0,
    truncated: false,
  },
  {
    ...base,
    id: 'turn1',
    kind: 'turn',
    durationMs: 4_200,
    costUsd: 0.1,
    isError: true,
    interrupted: false,
    changes: [
      {
        path: PATH,
        added: 1,
        removed: 0,
        created: false,
        counted: true,
        undoable: true,
        reverted: false,
        refusal: null,
      },
    ],
    revertable: true,
  },
]

describe('отладочный отчёт', () => {
  const report = buildFeedbackReport({
    environment: ENVIRONMENT,
    items: conversation,
    events: [{ at: 0, source: 'stderr', text: 'warning' }],
    scrub,
  })

  it('из разговора не уходит ни слова, ни пути, ни имени', () => {
    expect(report).not.toContain(SECRET)
    expect(report).not.toContain('private-client')
    expect(report).not.toContain('payroll')
    expect(report).not.toContain('maksim')
  })

  it('форма разговора на месте: виды, инструменты, размеры, исходы, время', () => {
    expect(report).toContain(ENVIRONMENT.join('\n'))
    expect(report).toMatch(/prompt {2}\d+ chars/)
    expect(report).toContain('~120 tokens')
    expect(report).toMatch(/\+1\.0s +Read {2}in \d+ B {2}f:[\w-]{6} {2}done {2}out \d+ B {2}0\.5s/)
    expect(report).toMatch(/· Bash {2}in \d+ B {2}error/)
    expect(report).toContain('notice forked\n')
    expect(report).toMatch(/notice cli-error {2}failed to read path:[\w-]{6}/)
    expect(report).toMatch(/shell {2}done exit 0 {2}out \d+ B/)
    expect(report).toContain('turn ended  failed  4.2s  1 files changed')
  })

  it('один и тот же файл - одна и та же метка', () => {
    const marks = report.match(/f:[\w-]{6}/g) ?? []

    expect(marks).toHaveLength(1)
    expect(report).toContain(marks[0]?.replace('f:', 'path:') ?? '-')
  })

  it('без вкладки и без событий - так и сказано', () => {
    const empty = buildFeedbackReport({ environment: ENVIRONMENT, items: null, events: [], scrub })

    expect(empty).toContain('nothing yet in this conversation')
    expect(empty).toContain('nothing went wrong')
  })

  it('длинный разговор режется с начала, окружение и заголовки на месте', () => {
    const many: FeedItem[] = Array.from({ length: 400 }, (_, index) => ({
      ...base,
      id: `x${index}`,
      kind: 'tool',
      name: `Tool${index}`.padEnd(400, 'x'),
      input: {},
      status: 'done',
      result: null,
      startedAt: 0,
      endedAt: 0,
      closedReason: null,
    }))
    const long = buildFeedbackReport({ environment: ENVIRONMENT, items: many, events: [], scrub })

    expect(long.length).toBeLessThanOrEqual(REPORT_MAX_CHARS)
    expect(long.startsWith(ENVIRONMENT[0] ?? '-')).toBe(true)
    expect(long).toContain('the earlier part of the outline was cut')
    expect(long).toContain('Tool399')
    expect(long).not.toContain('Tool0x')
    expect(long).toContain('--- what the panel ran into ---')
  })
})
