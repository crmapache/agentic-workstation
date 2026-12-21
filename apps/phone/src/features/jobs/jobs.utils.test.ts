import type { TFunction } from 'i18next'
import { it, expect, describe } from 'vitest'

import type { TaskScheduleWire } from '@agentic-workstation/remote-protocol/task-wire-types'

import { runLine, runButtons, minutesClock, scheduleText } from './jobs.utils'

/** t, который возвращает ключ и его параметры: проверяем, что выбрано, а не английский текст. */
const t = ((key: string, values?: Record<string, unknown>) =>
  values ? `${key} ${JSON.stringify(values)}` : key) as unknown as TFunction

const schedule = (over: Partial<TaskScheduleWire> = {}): TaskScheduleWire => ({
  repeat: 'daily',
  at: 9 * 60,
  days: [],
  monthDay: 1,
  date: '',
  every: 60,
  windows: [],
  ...over,
})

describe('ритм задания словами', () => {
  it('час - форматом часов IDE', () => {
    expect(minutesClock(9 * 60 + 5, '24h')).toBe('09:05')
    expect(minutesClock(13 * 60, '12h')).toBe('1:00 PM')
  })

  it('день, будни, список дней, месяц и последний день', () => {
    expect(scheduleText(t, schedule(), '24h')).toContain('jobs.schedule.daily')
    expect(scheduleText(t, schedule({ repeat: 'weekly', days: [1, 2, 3, 4, 5] }), '24h')).toContain(
      'jobs.schedule.weekdays',
    )
    expect(scheduleText(t, schedule({ repeat: 'weekly', days: [3, 1] }), '24h')).toContain(
      '"days":"jobs.days.1, jobs.days.3"',
    )
    expect(scheduleText(t, schedule({ repeat: 'monthly', monthDay: 31 }), '24h')).toContain(
      'jobs.schedule.monthlyLast',
    )
    expect(scheduleText(t, schedule({ repeat: 'manual' }), '24h')).toBe('jobs.schedule.manual')
  })

  it('шаг в окнах по дням: минуты или часы, окна часами IDE', () => {
    const every = scheduleText(
      t,
      schedule({ repeat: 'interval', every: 30, windows: [{ from: 540, to: 1080 }], days: [6, 7] }),
      '24h',
    )

    expect(every).toContain('jobs.schedule.on.weekend')
    expect(every).toContain('09:00-18:00')
    expect(every).toContain('jobs.schedule.steps.minutes')
  })
})

describe('прогон задания', () => {
  const run = {
    id: 'r1',
    taskId: 't1',
    taskName: 'Digest',
    provider: 'claude',
    state: 'failed',
    trigger: 'schedule',
    startedAt: 1,
    endedAt: 2,
    failure: 'ideClosed',
    skip: '',
    preview: 'Half done',
    costUsd: 0,
    asking: 0,
    folded: 1,
    hasChat: true,
    goal: false,
  }

  it('кнопки - как у окна: оборванный продолжают, идущий останавливают, спящего будят', () => {
    expect(runButtons(run)).toMatchObject({
      resume: true,
      again: true,
      openChat: true,
      stop: false,
    })
    expect(runButtons({ ...run, failure: 'gaveUp' }).resume).toBe(false)
    expect(runButtons({ ...run, state: 'sleeping', failure: '' })).toMatchObject({
      stop: true,
      wake: true,
      openChat: false,
    })
    expect(runButtons({ ...run, hasChat: false })).toMatchObject({ tell: false, resume: false })
  })

  it('строка прогона: сбой, пропуск свёрнутый числом, иначе начало отчёта', () => {
    expect(runLine(t, run)).toContain('jobs.failures.ideClosed')
    expect(runLine(t, { ...run, failure: '', skip: 'quiet', folded: 3 })).toContain('jobs.folded')
    expect(runLine(t, { ...run, failure: '' })).toBe('Half done')
    expect(runLine(t, { ...run, failure: '', preview: '## All **quiet** in `main`' })).toBe(
      'All quiet in main',
    )
  })
})
