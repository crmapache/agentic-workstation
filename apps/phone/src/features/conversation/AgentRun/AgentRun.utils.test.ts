import type { TFunction } from 'i18next'
import { it, expect, describe } from 'vitest'

import type { FeedItemWire } from '@agentic-workstation/remote-protocol/wire-types'

import {
  fleetOf,
  errandOf,
  reportOf,
  endNoteOf,
  factsText,
  hasAgentRun,
  isAgentCall,
  fleetAgentAt,
  isWorkflowCall,
} from './AgentRun.utils'

/** Подстановка вместо i18next: видно, какой ключ взят и с чем. */
const t = ((key: string, options?: Record<string, unknown>) =>
  `${key}${options ? JSON.stringify(options) : ''}`) as unknown as TFunction

const fleetAgent = (over: Record<string, unknown> = {}) => ({
  index: 0,
  label: 'Audit: area 9',
  state: 'done',
  agentId: 'a1b2',
  model: 'claude-opus-5-5',
  durationMs: 18_000,
  startedAt: 1_000,
  tokens: 42_100,
  toolCalls: 11,
  attempt: 0,
  cached: false,
  error: '',
  prompt: 'Audit area 9',
  result: '{"findings": []}',
  ...over,
})

const workflow = (over: Record<string, unknown> = {}): FeedItemWire => ({
  id: 'w1',
  kind: 'tool',
  name: 'Workflow',
  status: 'running',
  input: { scriptPath: '~/.claude/x.js', args: { mode: 'audit' } },
  action: { kind: 'agent', agent: '', description: '', prompt: '', workflow: true },
  task: {
    taskId: 'task_1',
    kind: 'workflow',
    outcome: null,
    fleet: {
      phases: [
        {
          index: 0,
          title: 'Audit',
          agents: [fleetAgent(), fleetAgent({ index: 1, state: 'running', durationMs: null })],
        },
        { index: null, title: '', agents: [fleetAgent({ index: 2, state: 'queued' })] },
      ],
      log: ['4 of 13 done'],
      running: 1,
      done: 1,
      failed: 0,
      total: 3,
    },
  },
  ...over,
})

describe('флот workflow на телефоне', () => {
  it('отчёт CLI - фазами и агентами; безымянная группа без заголовка', () => {
    const fleet = fleetOf(workflow())

    expect(fleet?.phases.map((phase) => [phase.key, phase.title, phase.agents.length])).toEqual([
      ['0', 'Audit', 2],
      ['loose-1', '', 1],
    ])
    expect(fleet).toMatchObject({ log: ['4 of 13 done'], running: 1, done: 1, total: 3 })
    expect(fleetAgentAt(fleet, 2)).toMatchObject({ state: 'queued', label: 'Audit: area 9' })
    expect(fleetAgentAt(fleet, 7)).toBeNull()
  })

  it('кривое поле - пусто, а не падение: незнакомое состояние - в очереди', () => {
    const odd = workflow({
      task: {
        kind: 'workflow',
        fleet: { phases: [{ agents: [{ state: 'weird', tokens: 'x' }] }] },
      },
    })
    const [agent] = fleetOf(odd)?.phases[0]?.agents ?? []

    expect(agent).toMatchObject({ state: 'queued', tokens: 0, durationMs: null, label: '' })
    expect(fleetOf(workflow({ task: { kind: 'workflow', fleet: null } }))).toBeNull()
  })

  it('факты агента - словами телефона; идущий тикает по часам IDE', () => {
    const fleet = fleetOf(workflow())

    expect(factsText(t, fleetAgentAt(fleet, 0)!, 0, { dropped: false, withError: true })).toBe(
      'time.seconds{"count":18} · 42k · agentRun.tools{"count":11}',
    )
    expect(factsText(t, fleetAgentAt(fleet, 1)!, 6_000, { dropped: false, withError: true })).toBe(
      'time.seconds{"count":5} · 42k · agentRun.tools{"count":11}',
    )
  })
})

describe('вызов агента на телефоне', () => {
  it('агент и флот узнаются по виду действия, у IDE постарше - по имени', () => {
    expect(isAgentCall(workflow())).toBe(true)
    expect(isWorkflowCall(workflow())).toBe(true)
    expect(isAgentCall({ id: 'b', kind: 'tool', name: 'Workflow' })).toBe(true)
    expect(isWorkflowCall({ id: 'b', kind: 'tool', name: 'Workflow' })).toBe(true)
    expect(isAgentCall({ id: 'c', kind: 'tool', name: 'Bash', action: { kind: 'command' } })).toBe(
      false,
    )
  })

  it('задание словами модели, отчёт - только у кончившего', () => {
    const agent = workflow({
      action: {
        kind: 'agent',
        agent: 'reviewer',
        description: '',
        prompt: ' Review it ',
        workflow: false,
      },
      status: 'done',
      result: { text: 'All good.' },
    })

    expect(errandOf(agent)).toBe('Review it')
    expect(reportOf(agent)).toBe('All good.')
    expect(reportOf({ ...agent, status: 'running' })).toBe('')
  })

  it('чем кончился, если не ответом; раскрывать нечего - строка не раскрывается', () => {
    const stopped = workflow({ status: 'interrupted', closedReason: 'exited' })

    expect(endNoteOf(t, stopped)).toEqual({ text: 'agentRun.closed.exited', tone: 'bad' })
    expect(endNoteOf(t, workflow())).toBeNull()

    const bare = workflow({ task: { kind: 'workflow', outcome: null, fleet: null } })

    expect(hasAgentRun(bare)).toBe(false)
    expect(hasAgentRun(workflow())).toBe(true)
  })
})
