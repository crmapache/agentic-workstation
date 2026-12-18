import { it, expect, describe } from 'vitest'

import type { TrackerTaskWire } from '@agentic-workstation/remote-protocol/planning-wire-types'

import { bucketOf, bucketsOf, projectChipsOf } from './TasksScreen.utils'

const TODAY = '2026-12-18'

const task = (id: string, date: string | null, extra: Partial<TrackerTaskWire> = {}) => ({
  id,
  number: null,
  title: id,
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

describe('задачи по срокам', () => {
  it('корзина - по сроку от сегодня, в работе - отдельно при любом сроке', () => {
    expect(bucketOf(task('a', '2026-12-10'), TODAY)).toBe('overdue')
    expect(bucketOf(task('a', TODAY), TODAY)).toBe('today')
    expect(bucketOf(task('a', '2026-12-19'), TODAY)).toBe('tomorrow')
    expect(bucketOf(task('a', '2026-12-24'), TODAY)).toBe('week')
    expect(bucketOf(task('a', '2026-12-25'), TODAY)).toBe('later')
    expect(bucketOf(task('a', null), TODAY)).toBe('none')
    expect(bucketOf(task('a', '2026-12-10', { doing: true }), TODAY)).toBe('doing')
  })

  it('открытый пункт лога (ADR 0237): срок пункта раньше своего - корзина по нему, и у сделанной', () => {
    const checks = (date: string | null, open = 1) => ({
      open,
      next: date ? { date, time: '10:00' } : null,
    })

    expect(bucketOf(task('a', '2026-12-25', { checks: checks(TODAY) }), TODAY)).toBe('today')
    expect(bucketOf(task('a', null, { checks: checks('2026-12-17') }), TODAY)).toBe('overdue')
    expect(bucketOf(task('a', '2026-12-17', { checks: checks('2026-12-19') }), TODAY)).toBe(
      'overdue',
    )
    expect(
      bucketOf(task('a', '2026-12-01', { done: true, checks: checks('2026-12-19') }), TODAY),
    ).toBe('tomorrow')
    expect(bucketOf(task('a', '2026-12-01', { done: true, checks: checks(null) }), TODAY)).toBe(
      'none',
    )
    expect(bucketOf(task('a', '2026-12-25', { checks: checks(null) }), TODAY)).toBe('later')
  })

  it('корзины по порядку, пустых нет', () => {
    const groups = bucketsOf([task('b', null), task('a', TODAY), task('c', '2026-12-01')], TODAY)

    expect(groups.map((group) => group.bucket)).toEqual(['overdue', 'today', 'none'])
  })

  it('плашки проектов - по порядку списка машины, только с задачами; незнакомый - ключом', () => {
    const tasks = [
      task('a', null, { projectKey: 'p-b' }),
      task('b', null),
      task('c', null, { projectKey: 'p-x' }),
    ]
    const chips = projectChipsOf(tasks, [
      { key: 'p-a', name: 'improving' },
      { key: 'p-b', name: 'support' },
      { key: 'p-c', name: 'empty' },
    ])

    expect(chips).toEqual([
      { projectKey: 'p-a', name: 'improving', count: 1 },
      { projectKey: 'p-b', name: 'support', count: 1 },
      { projectKey: 'p-x', name: 'p-x', count: 1 },
    ])
  })
})
