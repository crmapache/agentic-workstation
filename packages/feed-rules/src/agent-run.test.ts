import { it, expect, describe } from 'vitest'

import type { FleetAgentFields } from './agent-run'
import {
  agentEnd,
  fleetDot,
  errandText,
  fleetFacts,
  compactTokens,
  agentHeadShown,
  isDroppedAgent,
  PROMPT_SHOWN_CHARS,
} from './agent-run'

const agent = (over: Partial<FleetAgentFields> = {}): FleetAgentFields => ({
  state: 'running',
  durationMs: null,
  startedAt: null,
  tokens: 0,
  toolCalls: 0,
  attempt: 0,
  cached: false,
  error: '',
  ...over,
})

describe('агент флота', () => {
  it('факты по порядку: попытка, кэш, время, токены, вызовы', () => {
    const done = agent({
      state: 'done',
      attempt: 2,
      cached: true,
      durationMs: 18_000,
      tokens: 42_100,
      toolCalls: 11,
    })

    expect(fleetFacts(done, 0, { dropped: false, withError: true })).toEqual([
      { kind: 'attempt', count: 2 },
      { kind: 'cached' },
      { kind: 'duration', ms: 18_000 },
      { kind: 'tokens', count: 42_100 },
      { kind: 'tools', count: 11 },
    ])
  })

  it('идущий тикает от начала, оборванный - нет и так и назван', () => {
    const running = agent({ startedAt: 1_000 })

    expect(fleetFacts(running, 6_000, { dropped: false, withError: true })).toEqual([
      { kind: 'duration', ms: 5_000 },
    ])
    expect(fleetFacts(running, 6_000, { dropped: true, withError: true })).toEqual([
      { kind: 'dropped' },
    ])
  })

  it('причина падения - по просьбе; ждущий и снятый - словом', () => {
    const failed = agent({ state: 'failed', error: 'boom' })

    expect(fleetFacts(failed, 0, { dropped: false, withError: true })).toEqual([
      { kind: 'error', text: 'boom' },
    ])
    expect(fleetFacts(failed, 0, { dropped: false, withError: false })).toEqual([])
    expect(fleetFacts(agent({ state: 'queued' }), 0, { dropped: false, withError: true })).toEqual([
      { kind: 'queued' },
    ])
    expect(fleetFacts(agent({ state: 'skipped' }), 0, { dropped: false, withError: true })).toEqual(
      [{ kind: 'skipped' }],
    )
  })

  it('оборван - только кончившийся прогон с идущим или ждущим агентом; точка у него тихая', () => {
    expect(isDroppedAgent('running', false)).toBe(true)
    expect(isDroppedAgent('queued', false)).toBe(true)
    expect(isDroppedAgent('running', true)).toBe(false)
    expect(isDroppedAgent('done', false)).toBe(false)
    expect(fleetDot('running', true)).toBe('idle')
    expect(fleetDot('running', false)).toBe('running')
    expect(fleetDot('failed', false)).toBe('crashed')
    expect(fleetDot('skipped', false)).toBe('idle')
  })

  it('токены коротко', () => {
    expect(compactTokens(850)).toBe('850')
    expect(compactTokens(4_210)).toBe('4.2k')
    expect(compactTokens(42_100)).toBe('42k')
    expect(compactTokens(1_300_000)).toBe('1.3M')
    expect(compactTokens(3_018_512_455)).toBe('3.0B')
  })
})

describe('вызов агента', () => {
  it('задание - без краёв и не длиннее предела', () => {
    expect(errandText('  review it  ')).toBe('review it')
    expect(errandText('x'.repeat(PROMPT_SHOWN_CHARS + 5))).toHaveLength(PROMPT_SHOWN_CHARS + 1)
  })

  it('закрыт без ответа - причиной; упал или остановлен - так и сказано; ответил - ничего', () => {
    expect(agentEnd('interrupted', 'replay', null)).toEqual({
      kind: 'closed',
      reason: 'replay',
      tone: 'dim',
    })
    expect(agentEnd('interrupted', 'exited', null)).toMatchObject({ reason: 'exited', tone: 'bad' })
    expect(agentEnd('error', null, 'failed')).toEqual({ kind: 'failed', tone: 'bad' })
    expect(agentEnd('done', null, 'stopped')).toEqual({ kind: 'stopped', tone: 'bad' })
    // Незнакомая причина (IDE новее телефона) - просто остановлен.
    expect(agentEnd('interrupted', 'newReason', null)).toEqual({ kind: 'stopped', tone: 'bad' })
    expect(agentEnd('done', null, 'completed')).toBeNull()
  })

  it('пока вызов пишется, тип и поручение встают, когда модель взялась за задание', () => {
    expect(agentHeadShown({ drafting: true, workflow: false, prompt: '' })).toBe(false)
    expect(agentHeadShown({ drafting: true, workflow: false, prompt: 'Y' })).toBe(true)
    expect(agentHeadShown({ drafting: false, workflow: false, prompt: '' })).toBe(true)
    expect(agentHeadShown({ drafting: true, workflow: true, prompt: '' })).toBe(true)
  })
})
