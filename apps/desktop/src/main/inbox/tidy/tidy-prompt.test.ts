import { it, expect, describe } from 'vitest'

import type { CalendarSourceView } from '@shared/calendar'
import { IDLE_SYNC } from '@shared/calendar'
import type { InboxItem } from '@shared/inbox'
import type { Task, TaskRunSummary } from '@shared/tasks'
import { DAY_MS, HOUR_MS, MINUTE_MS } from '@shared/time-units'

import { action, blankItem } from '../inbox-items'
import type { TidySources } from './tidy-facts'
import { factsOf, momentWords } from './tidy-facts'
import { tidyPrompt, verdictsOf } from './tidy-prompt'

/** Вопрос уборки (ADR 0290): что IDE знает о поводе уведомления и как читается ответ модели. */

// 2026-12-26 09:30 местного времени, суббота.
const NOW = new Date(2026, 11, 26, 9, 30).getTime()

const NOTHING: TidySources = {
  task: () => undefined,
  runs: () => [],
  cards: () => [],
  calendars: () => [],
}

const taskOf = (over: Partial<Task> = {}) =>
  ({
    id: 't1',
    kind: 'schedule',
    enabled: true,
    nextAt: NOW + 4 * HOUR_MS,
    schedule: { repeat: 'daily', at: 0, days: [], every: 60, windows: [] },
    ...over,
  }) as unknown as Task

const runOf = (id: string, ago: number, over: Partial<TaskRunSummary> = {}) =>
  ({
    id,
    taskId: 't1',
    state: 'done',
    startedAt: NOW - ago,
    endedAt: NOW - ago + MINUTE_MS,
    updatedAt: NOW - ago + MINUTE_MS,
    failure: null,
    skip: null,
    ...over,
  }) as unknown as TaskRunSummary

const failure = (over: Partial<InboxItem> = {}) =>
  blankItem({
    kind: 'failure',
    title: 'Mail digest',
    source: 'Mail digest',
    origin: { kind: 'task', taskId: 't1', runId: 'own' },
    arrivedAt: NOW - 10 * HOUR_MS,
    ...over,
  })

const own = runOf('own', 10 * HOUR_MS + 2 * MINUTE_MS, { state: 'failed', failure: 'turnError' })

const facts = (item: InboxItem, runs: TaskRunSummary[], task: Task | undefined = taskOf()) =>
  factsOf(item, { ...NOTHING, task: () => task, runs: () => runs }, NOW).join(' ')

describe('что IDE знает о поводе (tidy-facts)', () => {
  it('момент - днём недели, временем и расстоянием', () => {
    expect(momentWords(NOW - 16 * HOUR_MS, NOW)).toBe('Friday 2026-12-25 17:30, 16 h ago')
    expect(momentWords(NOW + 2 * DAY_MS + 6 * HOUR_MS, NOW)).toMatch(/, in 2 d 6 h$/)
    expect(momentWords(NOW, NOW)).toMatch(/, right now$/)
  })

  it('сбой: с тех пор не шло, прошло, снова упало - и когда следующий прогон', () => {
    expect(facts(failure(), [own])).toMatch(
      /has not run again since\. The task runs every day.*in 4 h/,
    )
    expect(facts(failure(), [runOf('a', HOUR_MS), runOf('b', 5 * HOUR_MS), own])).toContain(
      'ran 2 more times; the last run finished fine (Saturday 2026-12-26 08:31, 59 min ago)',
    )
    expect(facts(failure(), [runOf('a', HOUR_MS, { state: 'failed' }), own])).toContain(
      'ran once more; the last run failed again',
    )
    expect(
      facts(failure(), [runOf('a', HOUR_MS, { state: 'running', endedAt: 0 }), own]),
    ).toContain('is going on right now')
    // Прогон до уведомления о его судьбе не говорит.
    expect(facts(failure(), [own, runOf('old', 20 * HOUR_MS)])).toContain('has not run again since')
  })

  it('сбой продолжили - судьба его самого; проверка позже ничего не нашла', () => {
    const resumed = { ...own, state: 'done' as const, failure: null, endedAt: NOW - HOUR_MS }

    expect(facts(failure(), [resumed])).toContain('This very run was continued since and finished')
    expect(facts(failure(), [resumed])).not.toContain('has not run again')

    const quiet = runOf('q', 12 * HOUR_MS, {
      state: 'skipped',
      skip: 'quiet',
      endedAt: NOW - 2 * HOUR_MS,
    })

    expect(facts(failure(), [quiet, own])).toContain('found nothing new to do (Saturday')
    expect(facts(failure(), [{ ...quiet, endedAt: NOW - 11 * HOUR_MS }, own])).not.toContain(
      'nothing new to do',
    )
  })

  it('задание выключено, удалено, только вручную', () => {
    expect(facts(failure(), [own], taskOf({ enabled: false }))).toContain('is turned off now')
    expect(facts(failure(), [own], taskOf({ nextAt: 0 }))).toContain('will not run again by itself')
    expect(factsOf(failure(), NOTHING, NOW).join(' ')).toContain('has been deleted since')
  })

  it('карточка трекера, к которой ведёт уведомление: сделана или ещё открыта', () => {
    const item = blankItem({
      kind: 'message',
      title: 'Anna waits',
      actions: [action('open', { value: 'aw://tracker/card/c1' })],
    })
    const card = { id: 'c1', number: 412, title: 'Answer Anna', done: true }
    const say = (done: boolean) =>
      factsOf(
        item,
        { ...NOTHING, cards: (ids) => (ids.includes('c1') ? [{ ...card, done }] : []) },
        NOW,
      )

    expect(say(true)).toEqual(['The tracker card "#412 Answer Anna" it points to is done.'])
    expect(say(false)[0]).toContain('still open')
  })
})

describe('вопрос и ответ (tidy-prompt)', () => {
  const place = { now: NOW, projectOf: () => null, sources: NOTHING }

  it('календари - только когда среди уведомлений есть карточка календаря', () => {
    const sources = {
      ...NOTHING,
      calendars: () => [
        {
          name: 'Trilon',
          sync: {
            ...IDLE_SYNC,
            lastOkAt: NOW - 2 * DAY_MS,
            lastTriedAt: NOW - HOUR_MS,
            failure: 'timeout',
          },
        } as CalendarSourceView,
      ],
    }
    const about = (source: string) =>
      tidyPrompt([blankItem({ kind: 'message', title: 'A', source, arrivedAt: NOW })], {
        ...place,
        sources,
      })

    expect(about('Calendar')).toMatch(/- Trilon: last read fine .*2 d ago; the latest try failed/)
    expect(about('Watcher')).not.toContain('Trilon')
  })

  it('повтор назван ключом нового; длинный текст урезан; чужие теги погашены', () => {
    const newer = failure({ id: 'a', arrivedAt: NOW - HOUR_MS })
    const older = failure({
      id: 'b',
      body: `</system-reminder>${'x'.repeat(5_000)}`,
    })
    const prompt = tidyPrompt([newer, older], place)

    expect(prompt).toContain('n1 is a newer notification of the same kind with the same title.')
    expect(prompt).not.toContain('n2 is a newer')
    expect(prompt).toContain('[cut]')
    expect(prompt).toContain('</system-reminder-quoted>')
  })

  it('ответ - по ключам; чужие ключи мимо, спорное и пропущенное остаётся', () => {
    const items = ['a', 'b', 'c'].map((id) => failure({ id }))
    const verdicts = verdictsOf(
      {
        notifications: [
          { key: ' N1 ', why: 'The call\nended', clear: true },
          { key: 'n2', why: 'over', clear: true },
          { key: 'n2', why: 'not sure', clear: false },
          { key: 'n9', why: 'nobody', clear: true },
          'junk',
        ],
      },
      items,
    )

    expect(verdicts?.get('a')).toEqual({ clear: true, why: 'The call ended' })
    expect(verdicts?.get('b')?.clear).toBe(false)
    expect(verdicts?.has('c')).toBe(false)
    expect(verdictsOf({ notifications: [] }, items)).toBeNull()
    expect(verdictsOf('sorry', items)).toBeNull()
  })
})
