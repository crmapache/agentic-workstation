import { it, expect, describe } from 'vitest'

import type { TrackerTaskWire } from '@agentic-workstation/remote-protocol/planning-wire-types'

import { tasksDueCount } from './TabBar.utils'

const task = (date: string | null, extra: Partial<TrackerTaskWire> = {}): TrackerTaskWire => ({
  id: 'a',
  number: null,
  title: 'a',
  subtitle: '',
  due: date ? { date, time: null } : null,
  repeat: false,
  priority: 4,
  doing: false,
  done: false,
  blocked: false,
  waits: [],
  run: null,
  projectKey: 'p-a',
  place: { project: 'Main', flow: 'Week', group: 'Fri' },
  ...extra,
})

describe('метка на вкладке Tasks', () => {
  it('сегодня и просрочено - по сроку внимания: пункт лога на сегодня считается и у сделанной', () => {
    const today = { date: '2026-12-18', time: null }
    const tasks = [
      task('2026-12-17'),
      task('2026-12-18'),
      task('2026-12-25'),
      task('2026-12-25', { checks: { open: 1, next: today } }),
      task(null, { done: true, checks: { open: 1, next: today } }),
      task(null, { done: true, checks: { open: 1, next: null } }),
    ]

    expect(tasksDueCount(tasks, new Date(2026, 11, 18, 12))).toBe(4)
  })
})
