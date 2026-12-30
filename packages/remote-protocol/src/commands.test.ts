import { it, expect, describe } from 'vitest'

import {
  EFFORTS,
  parseCommand,
  COMMAND_NAMES,
  COMMAND_LIMITS,
  PERMISSION_MODES,
  REFUSED_COMMANDS,
  COMMAND_PATIENCE_MS,
  MAY_ARRIVE_IN_PARTS,
} from './commands'
import { INBOX_READ_MAX } from './inbox-commands'
import { CALENDAR_SPAN_MAX_MS } from './planning-commands'

const CONVERSATION = '6f1c2b8e-1d2a-4c3b-9e8f-0a1b2c3d4e5f'

const PROJECT = `p-${'A'.repeat(22)}`

const ok = (name: string, args: object) => parseCommand(name, args).ok

describe('команды телефона уровня ACC', () => {
  it('запрещённое не попадает в белый список ни одним именем', () => {
    for (const name of REFUSED_COMMANDS) expect(COMMAND_NAMES).not.toContain(name)
  })

  it('очередь разговора: отложить с фото частями, убрать и отправить сейчас - по id из IDE', () => {
    const queued = { conversationId: CONVERSATION, queuedId: CONVERSATION }

    expect(ok('conversation.enqueue', { conversationId: CONVERSATION, text: 'later' })).toBe(true)
    expect(MAY_ARRIVE_IN_PARTS.has('conversation.enqueue')).toBe(true)
    expect(ok('conversation.unqueue', queued)).toBe(true)
    expect(ok('conversation.sendQueued', queued)).toBe(true)
    expect(ok('conversation.unqueue', { ...queued, queuedId: '../q' })).toBe(false)
  })

  it('остановки: вопрос закрыть, процесс погасить, задачу - по имени CLI без разделителей', () => {
    expect(ok('conversation.dismiss', { conversationId: CONVERSATION, requestId: 'r1' })).toBe(true)
    expect(ok('conversation.forceStop', { conversationId: CONVERSATION })).toBe(true)
    expect(ok('conversation.stopTask', { conversationId: CONVERSATION, taskId: 'task_a1' })).toBe(
      true,
    )
    expect(ok('conversation.stopTask', { conversationId: CONVERSATION, taskId: 'a/../b' })).toBe(
      false,
    )
    expect(ok('conversation.cancelCarryOn', { conversationId: CONVERSATION })).toBe(true)
  })

  it('удалить разговор насовсем и закрыть вкладку - да (ADR 0155, 0259)', () => {
    expect(ok('conversation.delete', { conversationId: CONVERSATION })).toBe(true)
    expect(ok('conversation.delete', { conversationId: '../x' })).toBe(false)
    expect(ok('conversation.delete', {})).toBe(false)
    expect(
      ok('conversation.deleteHistory', {
        projectKey: PROJECT,
        provider: 'codex',
        sessionId: CONVERSATION,
      }),
    ).toBe(true)
    expect(
      ok('conversation.deleteHistory', {
        projectKey: PROJECT,
        provider: 'claude',
        sessionId: '../x',
      }),
    ).toBe(false)
    expect(ok('conversation.close', { conversationId: CONVERSATION })).toBe(true)
    expect(ok('conversation.close', { conversationId: '../x' })).toBe(false)
  })

  it('режим разговора - любой из режимов окна IDE у всех провайдеров, и ничего сверх них', () => {
    const setMode = (mode: unknown) =>
      ok('conversation.setMode', { conversationId: CONVERSATION, mode })

    for (const mode of PERMISSION_MODES) expect(setMode(mode)).toBe(true)
    // readOnly - у Codex и открытых моделей (ADR 0083): какие есть у разговора, говорит IDE.
    expect(PERMISSION_MODES).toEqual([
      'default',
      'acceptEdits',
      'readOnly',
      'plan',
      'auto',
      'bypassPermissions',
    ])
    expect(setMode('dontAsk')).toBe(false)
    expect(setMode('manual')).toBe(false)
    expect(ok('conversation.setMode', { conversationId: '../x', mode: 'plan' })).toBe(false)
    expect(COMMAND_LIMITS['conversation.setMode']).toBe(COMMAND_LIMITS['conversation.setModel'])
  })

  it('усилие - уровни всех провайдеров от minimal до ultra, и ничего сверх них', () => {
    const setEffort = (effort: unknown) =>
      ok('conversation.setEffort', { conversationId: CONVERSATION, effort })
    const newWith = (effort: unknown) =>
      ok('conversation.new', { projectKey: PROJECT, provider: 'codex', effort })

    expect(EFFORTS).toEqual(['minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra'])
    for (const effort of EFFORTS) expect(setEffort(effort)).toBe(true)
    expect(setEffort(null)).toBe(true)
    expect(setEffort('extreme')).toBe(false)
    expect(newWith('minimal')).toBe(true)
    expect(newWith('ultra')).toBe(true)
    expect(newWith('turbo')).toBe(false)
  })

  it('быстрый режим - флагом, вопрос сбоку - со своим id и непустым вопросом', () => {
    expect(ok('conversation.setFast', { conversationId: CONVERSATION, fast: true })).toBe(true)
    expect(ok('conversation.setFast', { conversationId: CONVERSATION, fast: 'yes' })).toBe(false)
    expect(
      ok('conversation.aside', { conversationId: CONVERSATION, askId: 'a1', question: 'why?' }),
    ).toBe(true)
    expect(
      ok('conversation.aside', { conversationId: CONVERSATION, askId: 'a1', question: '   ' }),
    ).toBe(false)
    expect(ok('conversation.asideCancel', { conversationId: CONVERSATION, askId: 'a/1' })).toBe(
      false,
    )
  })

  it('откат - к сообщению по UUID (у OpenCode - его msg_) и только тремя областями', () => {
    const rewind = (messageId: string, scope: string) =>
      ok('conversation.rewind', { conversationId: CONVERSATION, messageId, scope })

    expect(rewind(CONVERSATION, 'both')).toBe(true)
    expect(rewind('msg_01JQ8ZK4T2', 'conversation')).toBe(true)
    expect(rewind(CONVERSATION, 'files')).toBe(false)
    expect(rewind('a1:0', 'conversation')).toBe(false)
    expect(rewind('msg_../x', 'conversation')).toBe(false)
    expect(rewind('u1', 'conversation')).toBe(false)
    expect(
      ok('conversation.rewindPreview', { conversationId: CONVERSATION, messageId: CONVERSATION }),
    ).toBe(true)
  })

  it('поиск: набранный и описанный - непустой запрос, отмена по id прогона', () => {
    expect(ok('conversation.search', { projectKey: PROJECT, query: 'login' })).toBe(true)
    expect(ok('conversation.search', { projectKey: PROJECT, query: ' ' })).toBe(false)
    expect(
      ok('conversation.searchAi', { projectKey: PROJECT, runId: 'r1', query: 'the auth bug' }),
    ).toBe(true)
    expect(ok('conversation.searchCancel', { runId: 'r1' })).toBe(true)
  })

  it('аккаунты: обычный вход - пустой id, забыть - только добавленный', () => {
    expect(ok('accounts.list', {})).toBe(true)
    expect(ok('accounts.use', { accountId: '' })).toBe(true)
    expect(ok('accounts.use', { accountId: '0123456789abcdef' })).toBe(true)
    expect(ok('accounts.use', { accountId: 'someone@mail' })).toBe(false)
    expect(ok('accounts.forget', { accountId: '' })).toBe(false)
    expect(ok('accounts.rename', { accountId: '', alias: 'Work' })).toBe(true)
    expect(ok('connectors.reconnect', { connectorId: CONVERSATION })).toBe(true)
    expect(ok('projects.open', { projectKey: PROJECT })).toBe(true)
  })

  it('сценарии: час в пределах суток, ритм из списка, очередь чистится и закрывается (ADR 0259)', () => {
    const hour = {
      projectKey: PROJECT,
      scenarioId: 'tidy',
      scope: 'project',
      scheduleId: '',
      at: 9 * 60,
      repeat: 'weekly',
      weekday: 1,
      inputs: {},
      worktree: true,
      provider: 'claude',
    }

    expect(ok('scenarios.schedule', hour)).toBe(true)
    expect(ok('scenarios.schedule', { ...hour, at: 24 * 60 })).toBe(false)
    expect(ok('scenarios.schedule', { ...hour, repeat: 'hourly' })).toBe(false)
    expect(ok('scenarios.schedule', { ...hour, weekday: 0 })).toBe(false)
    expect(ok('scenarios.queue', { queueId: 'q1', action: { kind: 'clear' } })).toBe(true)
    expect(ok('scenarios.queue', { queueId: 'q1', action: { kind: 'alongside' } })).toBe(true)
    expect(ok('scenarios.queue', { queueId: 'q1', action: { kind: 'close' } })).toBe(true)
    expect(
      ok('scenarios.queue', { queueId: 'q1', action: { kind: 'markDone', itemId: 'i1' } }),
    ).toBe(true)
    expect(ok('scenarios.queue', { queueId: 'q1', action: { kind: 'remove' } })).toBe(false)
    expect(ok('scenarios.log', { projectKey: PROJECT, runId: 'r1', key: 'head' })).toBe(true)
    expect(
      ok('scenarios.draft', {
        projectKey: PROJECT,
        draftId: 'd1',
        description: 'Tidy the repo',
        scope: 'user',
      }),
    ).toBe(true)
    expect(ok('scenarios.saveDraft', { projectKey: PROJECT, draftId: 'd1' })).toBe(true)
    expect(ok('scenarios.save', {})).toBe(false)
  })

  it('долгие команды ждут дольше обычного, и только названные', () => {
    for (const [name, ms] of Object.entries(COMMAND_PATIENCE_MS)) {
      expect(COMMAND_NAMES).toContain(name)
      expect(ms).toBeGreaterThan(60_000)
    }
  })

  it('календарь и трекер: период не пустой и не длиннее месяца, id без путей', () => {
    const day = 24 * 60 * 60 * 1000
    const from = Date.UTC(2026, 11, 14)

    expect(ok('calendar.events', { from, to: from + 7 * day })).toBe(true)
    expect(ok('calendar.events', { from, to: from + CALENDAR_SPAN_MAX_MS })).toBe(true)
    expect(ok('calendar.events', { from, to: from + CALENDAR_SPAN_MAX_MS + 1 })).toBe(false)
    expect(ok('calendar.events', { from, to: from })).toBe(false)
    expect(ok('calendar.events', { from: from + day, to: from })).toBe(false)
    expect(ok('calendar.events', { from: 1.5, to: day })).toBe(false)
    expect(ok('calendar.sync', {})).toBe(true)
    expect(ok('tracker.board', { projectKey: PROJECT })).toBe(true)
    expect(ok('tracker.board', { projectKey: '/Users/max/p' })).toBe(false)
    expect(ok('tracker.card', { projectKey: PROJECT, cardId: CONVERSATION })).toBe(true)
    expect(ok('tracker.card', { projectKey: PROJECT, cardId: '../card' })).toBe(false)
    expect(ok('tracker.numbers', { projectKey: PROJECT })).toBe(true)
    expect(ok('tracker.numbers', {})).toBe(false)
    expect(ok('tracker.tasks', {})).toBe(true)

    expect(REFUSED_COMMANDS).toContain('calendar.respond')
  })

  it('уведомления IDE: лента, нажатие и закрытие по id из IDE, прочитано - пачкой с потолком', () => {
    const itemId = CONVERSATION

    expect(ok('inbox.list', {})).toBe(true)
    expect(ok('inbox.act', { itemId, actionId: 'b0', text: 'ship it' })).toBe(true)
    expect(ok('inbox.act', { itemId, actionId: 'b0' })).toBe(true)
    expect(parseCommand('inbox.act', { itemId, actionId: 'b0' })).toEqual({
      ok: true,
      command: { name: 'inbox.act', args: { itemId, actionId: 'b0', text: '' } },
    })
    expect(ok('inbox.act', { itemId: '../x', actionId: 'b0' })).toBe(false)
    expect(ok('inbox.act', { itemId, actionId: 'b 0' })).toBe(false)
    expect(ok('inbox.dismiss', { itemId })).toBe(true)
    expect(ok('inbox.dismiss', {})).toBe(false)
    expect(ok('inbox.rate', { itemId, rating: 'down' })).toBe(true)
    expect(ok('inbox.rate', { itemId, rating: null })).toBe(true)
    expect(ok('inbox.rate', { itemId, rating: 'spam' })).toBe(false)
    expect(ok('inbox.rate', { itemId })).toBe(false)
    expect(ok('inbox.read', { itemIds: [itemId] })).toBe(true)
    expect(ok('inbox.read', { itemIds: [] })).toBe(false)
    expect(
      ok('inbox.read', { itemIds: Array.from({ length: INBOX_READ_MAX + 1 }, () => itemId) }),
    ).toBe(false)

    expect(ok('inbox.tidy', {})).toBe(true)
    expect(ok('inbox.dropTidy', {})).toBe(true)
    expect(ok('inbox.undoTidy', {})).toBe(true)
    expect(ok('inbox.putBack', { itemId })).toBe(true)
    expect(ok('inbox.putBack', {})).toBe(false)

    for (const name of [
      'inbox.list',
      'inbox.act',
      'inbox.dismiss',
      'inbox.read',
      'inbox.tidy',
      'inbox.putBack',
    ] as const) {
      expect(COMMAND_LIMITS[name]).toBeGreaterThan(0)
    }
  })
})
