import { structuredPatch } from 'diff'
import { it, expect, describe } from 'vitest'

import type { FeedItem, ToolAction, ToolFeedItem } from '@shared/conversation-feed'
import type { Recording } from '@shared/recordings'

import { diffStats, rowsFromPatch } from './diff.utils'
import { sameRow, rowIdOfItem, savedPageId, buildFeedRows, checkedFileId } from './feed-rows.utils'
import type { FeedRow } from './panel.types'
import { formatTokens, relativePath, touchesFiles, formatDuration } from './panel.utils'

/** Вид действия по имени - как его поставил бы драйвер Claude. */
const ACTIONS: Record<string, ToolAction> = {
  Read: { kind: 'read', path: '', line: null },
  Grep: { kind: 'search', pattern: '', path: '' },
  Bash: { kind: 'command', command: '', description: '' },
  Edit: { kind: 'edit', path: '', preview: [] },
  Write: { kind: 'write', path: '', preview: [], lines: 0 },
  TaskUpdate: { kind: 'todo' },
  ToolSearch: { kind: 'todo' },
  AskUserQuestion: { kind: 'question', questions: [] },
  Task: { kind: 'agent', agent: '', description: '', prompt: '', workflow: false },
}

const tool = (id: string, name: string, parent: string | null = null): ToolFeedItem => ({
  kind: 'tool',
  id,
  parentToolUseId: parent,
  name,
  input: {},
  action: ACTIONS[name] ?? { kind: 'other', target: '', path: '' },
  status: 'done',
  result: null,
  startedAt: 0,
  endedAt: 0,
  closedReason: null,
})

const text = (id: string): FeedItem => ({
  kind: 'assistant',
  id,
  parentToolUseId: null,
  text: 'hi',
  streaming: false,
})

const thought = (id: string, text = ''): FeedItem => ({
  kind: 'thinking',
  id,
  parentToolUseId: null,
  text,
  streaming: false,
  tokens: 120,
})

describe('строки ленты', () => {
  it('подряд идущие вызовы - одна группа, текст её разрывает', () => {
    const rows = buildFeedRows([tool('a', 'Read'), tool('b', 'Grep'), text('t'), tool('c', 'Bash')])

    expect(rows.map((row) => row.kind)).toEqual(['tools', 'assistant', 'tools'])
    expect(rows[0]?.kind === 'tools' && rows[0].items.map((item) => item.id)).toEqual(['a', 'b'])
  })

  it('правка - своя карточка, список задач и поиск инструментов не рисуются', () => {
    const rows = buildFeedRows([
      tool('a', 'Read'),
      tool('b', 'TaskUpdate'),
      tool('c', 'Edit'),
      tool('d', 'ToolSearch'),
    ])

    expect(rows.map((row) => row.kind)).toEqual(['tools', 'edit'])
  })

  it('мысли между вызовами - одна карточка THINK, вызовы - одна группа, скрытые мысли не рисуются', () => {
    const rows = buildFeedRows([
      thought('t1', 'look at the file'),
      tool('a', 'Read'),
      thought('t2', 'one more'),
      thought('quiet'),
      tool('b', 'Bash'),
    ])

    expect(rows.map((row) => row.kind)).toEqual(['think', 'tools'])
    expect(rows[0]?.kind === 'think' && rows[0].items.map((item) => item.id)).toEqual(['t1', 't2'])
    expect(rows[1]?.kind === 'tools' && rows[1].items.map((item) => item.id)).toEqual(['a', 'b'])
  })

  it('Write идёт в группе, правка рвёт её; вопрос без ответа в ленте не стоит', () => {
    const asked = { ...tool('q', 'AskUserQuestion'), status: 'running' } as FeedItem
    const rows = buildFeedRows([tool('a', 'Write'), tool('b', 'Edit'), tool('c', 'Read'), asked])

    expect(rows.map((row) => row.kind)).toEqual(['tools', 'edit', 'tools'])
  })

  it('работа субагента лежит внутри его карточки', () => {
    const rows = buildFeedRows([tool('agent', 'Task'), tool('x', 'Read', 'agent'), text('t')])

    expect(rows.map((row) => row.kind)).toEqual(['agent', 'assistant'])
    expect(rows[0]?.kind === 'agent' && rows[0].children.map((item) => item.id)).toEqual(['x'])
  })

  it('строка элемента: своя, группа, мысли, карточка субагента; нет в ленте - нет строки', () => {
    const rows = buildFeedRows([
      thought('t1', 'look'),
      tool('a', 'Read'),
      tool('b', 'Grep'),
      text('t'),
      tool('agent', 'Task'),
      tool('x', 'Read', 'agent'),
    ])

    expect(rowIdOfItem(rows, 't')).toBe('t')
    expect(rowIdOfItem(rows, 't1')).toBe('think:t1')
    expect(rowIdOfItem(rows, 'b')).toBe('group:a')
    expect(rowIdOfItem(rows, 'x')).toBe('agent')
    expect(rowIdOfItem(rows, 'gone')).toBeUndefined()
  })
})

describe('файл, который ИИ проверил для людей', () => {
  const check = (id: string, file: string, isPassed = true): ToolFeedItem => ({
    ...tool(id, 'mcp__workstation__check_file'),
    status: isPassed ? 'done' : 'error',
    result: {
      text: `{\n  "checked": true,\n  "file": "aw://attachment/${file}"\n}`,
      isError: !isPassed,
      truncated: false,
    },
  })

  it('карточка стоит у последней проверки, и у непропущенного файла тоже', () => {
    const rows = buildFeedRows([
      check('a', 'f1', false),
      text('t'),
      check('b', 'f1'),
      check('c', 'f2'),
    ])

    expect(rows.map((row) => row.kind)).toEqual([
      'tools',
      'assistant',
      'tools',
      'file',
      'tools',
      'file',
    ])
    expect(rows.flatMap((row) => (row.kind === 'file' ? row.attachmentId : []))).toEqual([
      'f1',
      'f2',
    ])
  })

  it('список полки и загрузка файла карточку не ставят', () => {
    const listed: ToolFeedItem = {
      ...check('a', 'f1'),
      result: { text: 'aw://attachment/f1', isError: false, truncated: false },
    }

    expect(checkedFileId(listed)).toBeNull()
  })
})

describe('та же строка', () => {
  it('нетронутые элементы - та же строка, тронутый - другая', () => {
    const items = [tool('a', 'Read'), tool('b', 'Grep'), text('t')]
    const before = buildFeedRows(items)
    const same = buildFeedRows([...items])
    const changed = buildFeedRows([
      items[0],
      { ...tool('b', 'Grep'), status: 'done' },
      items[2],
    ] as FeedItem[])

    expect(before.every((row, index) => same[index] && sameRow(row, same[index]))).toBe(true)
    expect(before[0] && changed[0] && sameRow(before[0], changed[0])).toBe(false)
    expect(before[1] && changed[1] && sameRow(before[1], changed[1])).toBe(true)
  })
})

describe('патч, после которого дерево перечитывается', () => {
  it('откат, итог хода и отработавшая команда - да, текст ответа - нет', () => {
    const shell = (status: 'running' | 'done') =>
      ({
        kind: 'shell',
        id: 's',
        parentToolUseId: null,
        command: 'ls',
        status,
        stdout: '',
        stderr: '',
        exitCode: null,
        truncated: false,
      }) as const

    expect(touchesFiles({ conversationId: 'c', upserts: [text('a')] })).toBe(false)
    expect(touchesFiles({ conversationId: 'c', upserts: [shell('running')] })).toBe(false)
    expect(touchesFiles({ conversationId: 'c', upserts: [shell('done')] })).toBe(true)
    expect(touchesFiles({ conversationId: 'c', upserts: [], removes: ['u1'] })).toBe(true)
  })
})

describe('подписи', () => {
  it('время, токены и пути', () => {
    expect(formatDuration(400)).toBe('0.4s')
    expect(formatDuration(65_000)).toBe('1m 05s')
    expect(formatDuration(59_600)).toBe('1m 00s')
    expect(formatDuration(3_725_000)).toBe('1h 02m 05s')
    expect(formatDuration(-200)).toBe('0.0s')
    expect(formatTokens(12_400)).toBe('12k')
    expect(formatTokens(950)).toBe('950')
    expect(relativePath('/p/src/a.ts', '/p')).toBe('src/a.ts')
    expect(relativePath('/other/a.ts', '/p')).toBe('/other/a.ts')
  })
})

describe('дифф правки', () => {
  it('дифф по входу - удалённое и добавленное с контекстом, без номеров строк', () => {
    const rows = rowsFromPatch(
      structuredPatch('', '', 'a\nb\nc', 'a\nB\nc', '', '', { context: 2 }).hunks,
      false,
    )

    expect(rows.map((row) => `${row.kind}:${row.text}`)).toEqual([
      'ctx:a',
      'del:b',
      'add:B',
      'ctx:c',
    ])
    expect(diffStats(rows)).toEqual({ added: 1, removed: 1 })
  })

  it('из патча CLI - номера строк файла', () => {
    const rows = rowsFromPatch(
      [{ oldStart: 10, oldLines: 2, newStart: 10, newLines: 2, lines: [' x', '-y', '+z'] }],
      true,
    )

    expect(rows.map((row) => row.line)).toEqual([10, 11, 11])
  })
})

describe('страница артефакта в ленте', () => {
  const save = (id: string, page: string, parent: string | null = null): ToolFeedItem => ({
    ...tool(id, 'artifact_save', parent),
    action: { kind: 'mcp', server: 'workstation', tool: 'artifact_save', target: '', path: '' },
    result: {
      text: `{ "id": "${page}", "link": "aw://artifact/${page}", "saved": true }`,
      isError: false,
      truncated: false,
    },
  })

  it('карточка встаёт у последнего сохранения и разрывает пачку', () => {
    const rows = buildFeedRows([
      save('a', 'p1'),
      tool('b', 'Read'),
      save('c', 'p1'),
      tool('d', 'Read'),
    ])

    expect(rows.map((row) => [row.kind, row.id])).toEqual([
      ['tools', 'group:a'],
      ['page', 'page:p1'],
      ['tools', 'group:d'],
    ])
  })

  it('сохранил субагент - карточка под ним', () => {
    const rows = buildFeedRows([tool('agent', 'Task'), save('x', 'p2', 'agent')])

    expect(rows.map((row) => row.id)).toEqual(['agent', 'page:p2'])
  })

  it('неудача, чтение и чужие вызовы карточки не дают', () => {
    expect(savedPageId({ ...save('a', 'p'), status: 'error' })).toBeNull()
    expect(savedPageId(tool('a', 'Read'))).toBeNull()
    expect(
      savedPageId({
        ...save('a', 'p'),
        result: { text: '{"link":"aw://artifact/p"}', isError: false, truncated: false },
      }),
    ).toBeNull()
  })
})

describe('записи работы в ленте (ADR 0311)', () => {
  const film = (id: string, anchor: string): Recording => ({
    id,
    projectPath: '/p',
    anchor,
    sources: ['browser'],
    title: '',
    host: 'renfe.com',
    startedAt: 0,
    durationMs: 5000,
    poster: [0, 1],
    isAvailable: true,
  })

  it('стоит под своим вызовом и разрывает группу; у субагента - под его карточкой', () => {
    const items = [
      tool('a', 'Read'),
      tool('b', 'click'),
      tool('c', 'Grep'),
      tool('agent', 'Task'),
      tool('inner', 'click', 'agent'),
    ]
    const rows = buildFeedRows(items, [film('r1', 'b'), film('r2', 'inner'), film('r3', 'gone')])

    expect(rows.map((row) => row.id)).toEqual([
      'group:a',
      'recording:r1',
      'group:c',
      'agent',
      'recording:r2',
    ])
  })

  it('файл пропал - строка перерисуется, хотя вызов тот же', () => {
    const before = film('r1', 'b')
    const item = tool('b', 'click')
    const row = (recording: Recording): FeedRow => ({ kind: 'recording', id: 'r', item, recording })

    expect(sameRow(row(before), row(before))).toBe(true)
    expect(sameRow(row(before), row({ ...before, isAvailable: false }))).toBe(false)
  })
})
