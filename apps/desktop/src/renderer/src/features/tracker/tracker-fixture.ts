import type { TrackerCard, TrackerList, TrackerGroup, TrackerTemplate } from '@shared/tracker'
import { dayTitle, dayGroupId } from '@shared/tracker-days'

/** Карточка, колонка, день и лист для тестов окна: пустые поля - здесь, а не копией в каждом тесте. */

export const cardOf = (id: string, fields: Partial<TrackerCard> = {}): TrackerCard => ({
  id,
  number: null,
  title: id,
  subtitle: '',
  description: '',
  due: null,
  repeat: null,
  priority: 4,
  doing: false,
  done: false,
  doneAt: null,
  subtasks: [],
  day: fields.due ?? null,
  scenario: null,
  autoRun: false,
  autoRunFailure: null,
  autoRunSent: false,
  run: null,
  lock: null,
  blockedBy: [],
  obstacles: [],
  blockers: [],
  blocked: false,
  unblocks: [],
  comments: 0,
  checks: { open: 0, next: null },
  ...fields,
})

export const columnOf = (
  id: string,
  tasks: TrackerCard[],
  fields: Partial<TrackerGroup> = {},
): TrackerGroup => ({
  id,
  title: id.toUpperCase(),
  subtitle: '',
  isDay: false,
  day: null,
  done: false,
  tasks,
  ...fields,
})

/** День недельного листа: карточки получают его сроком. */
export const dayOf = (listId: string, date: string | null, tasks: TrackerCard[]): TrackerGroup => ({
  ...columnOf(dayGroupId(listId, date), []),
  title: dayTitle(date),
  isDay: true,
  day: date,
  tasks: tasks.map((card) => ({
    ...card,
    due: date ? { date, time: card.due?.time ?? null } : null,
  })),
})

export const listOf = (
  id: string,
  groups: TrackerGroup[],
  template: TrackerTemplate = 'board',
): TrackerList => ({ id, title: id.toUpperCase(), description: '', template, groups })
