import { it, expect, describe } from 'vitest'

import { parseCommand, COMMAND_NAMES, COMMAND_LIMITS, REFUSED_COMMANDS } from './commands'

const PROJECT = 'p-AAAAAAAAAAAAAAAAAAAAAA'
const ID = '0e0b5a54-7a51-4f43-9d0e-6a1c2b3d4e01'

const ok = (name: string, args: unknown) => parseCommand(name, args).ok

describe('второй набор команд телефона (ADR 0259-0261)', () => {
  it('у каждой новой команды есть предел частоты, запрещённое не попало в список', () => {
    for (const name of COMMAND_NAMES) expect(COMMAND_LIMITS[name]).toBeGreaterThan(0)
    for (const name of REFUSED_COMMANDS) expect(COMMAND_NAMES).not.toContain(name)
  })

  it('задания: прогон и задание - по id без путей, слова - текстом', () => {
    expect(ok('tasks.list', { projectKey: PROJECT })).toBe(true)
    expect(ok('tasks.run', { runId: ID })).toBe(true)
    expect(ok('tasks.run', { runId: '../x' })).toBe(false)
    expect(ok('tasks.log', { runId: ID, before: 'item-1' })).toBe(true)
    expect(ok('tasks.setEnabled', { taskId: ID, enabled: false })).toBe(true)
    expect(ok('tasks.skipNext', { taskId: ID })).toBe(false)
    expect(ok('tasks.tell', { runId: ID, text: 'go on' })).toBe(true)
    expect(ok('tasks.save', { task: {} })).toBe(false)
  })

  it('хранилище: значения только вписываются, пустое и чужие поля - отказ', () => {
    expect(ok('vault.list', { projectKey: PROJECT })).toBe(true)
    expect(ok('vault.fill', { projectKey: PROJECT, entryId: ID, password: 'p4ss' })).toBe(true)
    expect(ok('vault.fill', { projectKey: PROJECT, entryId: ID, password: '' })).toBe(false)
    expect(
      parseCommand('vault.fill', {
        projectKey: PROJECT,
        entryId: ID,
        vars: [{ id: 'v1', value: 'k' }],
      }),
    ).toEqual({
      ok: true,
      command: {
        name: 'vault.fill',
        args: { projectKey: PROJECT, entryId: ID, fields: [], vars: [{ id: 'v1', value: 'k' }] },
      },
    })
    expect(ok('vault.reveal', { projectKey: PROJECT, entryId: ID })).toBe(false)
  })

  it('трекер: только карточки и комментарии, календарь: источники по полям формы', () => {
    const apply = (op: object) => ok('tracker.apply', { projectKey: PROJECT, op })

    expect(apply({ kind: 'card.create', groupId: 'g1', fields: { title: 'Call Anna' } })).toBe(true)
    expect(apply({ kind: 'card.create', groupId: 'g1', fields: { title: ' ' } })).toBe(false)
    expect(
      apply({
        kind: 'card.update',
        cardId: 'c1',
        fields: { due: { date: '2026-12-21', time: null } },
      }),
    ).toBe(true)
    expect(apply({ kind: 'card.update', cardId: 'c1', fields: { due: { date: 'monday' } } })).toBe(
      false,
    )
    expect(apply({ kind: 'card.move', cardId: 'c1', groupId: 'g2', beforeId: null })).toBe(true)
    expect(apply({ kind: 'comment.add', cardId: 'c1', text: '' })).toBe(false)
    expect(apply({ kind: 'card.delete', id: 'c1' })).toBe(false)
    expect(apply({ kind: 'project.purge', id: 'p1' })).toBe(false)
    expect(
      ok('tracker.send', {
        projectKey: PROJECT,
        source: { kind: 'group', groupId: 'g1' },
        target: { kind: 'new', worktree: true },
      }),
    ).toBe(true)

    const source = { id: null, name: 'Work', color: 2, visible: true, inOverlaps: true }

    expect(ok('calendar.saveSource', { source: { ...source, kind: 'ics', url: '' } })).toBe(true)
    expect(ok('calendar.saveSource', { source: { ...source, kind: 'ai-browser' } })).toBe(false)
    expect(
      ok('calendar.saveSource', { source: { ...source, color: 9, kind: 'ics', url: '' } }),
    ).toBe(false)
    expect(ok('calendar.patchSource', { sourceId: 's1', visible: false })).toBe(true)
    expect(ok('calendar.markOverlap', { key: 'a|b', seen: true })).toBe(true)
  })

  it('git: путь файла - строкой из списка IDE, коммит - без своих слов', () => {
    expect(ok('git.changes', { projectKey: PROJECT })).toBe(true)
    expect(ok('git.diff', { projectKey: PROJECT, path: 'src/app.ts' })).toBe(true)
    expect(ok('git.diff', { projectKey: PROJECT, path: '' })).toBe(false)
    expect(parseCommand('git.commitPush', { projectKey: PROJECT, message: 'hi' })).toEqual({
      ok: true,
      command: { name: 'git.commitPush', args: { projectKey: PROJECT } },
    })
  })

  it('вкладки, Computer Use и ответы уведомлений', () => {
    expect(ok('conversation.fork', { conversationId: ID, beforeMessageId: null })).toBe(true)
    expect(ok('conversation.pin', { conversationId: ID, pinned: true })).toBe(true)
    expect(ok('computer.control', { action: 'stop', seen: 'working' })).toBe(true)
    expect(ok('computer.control', { action: 'mute', seen: 'working' })).toBe(false)
    expect(
      ok('inbox.act', { itemId: ID, actionId: 'answer', answers: { 'Which day?': 'Friday' } }),
    ).toBe(true)
    expect(ok('inbox.remind', { title: 'Call Anna', body: '', deliverAt: 1_800_000_000_000 })).toBe(
      true,
    )
    expect(ok('inbox.remind', { title: '', body: '', deliverAt: 1 })).toBe(false)
    expect(ok('inbox.clearDone', {})).toBe(true)
  })
})
