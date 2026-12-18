import type { TrackerTaskWire } from '@agentic-workstation/remote-protocol/planning-wire-types'
import { attentionDue } from '@agentic-workstation/remote-protocol/tracker-attention'

import { daysBetween } from '../../../lib/days.utils'
import type { TaskBucket, BucketGroup, ProjectChip } from './TasksScreen.types'

/** Порядок корзин сверху вниз. */
export const BUCKETS: readonly TaskBucket[] = [
  'doing',
  'overdue',
  'today',
  'tomorrow',
  'week',
  'later',
  'none',
]

/** Корзины, свёрнутые до пары строк: позже и без срока - не то, что делать сегодня. */
export const FOLDED: ReadonlySet<TaskBucket> = new Set(['later', 'none'])

/** Сколько строк у свёрнутой корзины до «показать ещё». */
export const FOLDED_ROWS = 2

/** Неделя вперёд - до этого числа дней. */
const WEEK_DAYS = 7

/**
 * Корзина задачи: «в работе» - отдельно, иначе по сроку внимания (ADR 0237) - своему или
 * ближайшего открытого пункта лога, что раньше. Пункт на сегодня кладёт в «сегодня» и карточку
 * со сроком позже, и сделанную.
 */
export const bucketOf = (task: TrackerTaskWire, today: string): TaskBucket => {
  if (task.doing && !task.done) return 'doing'

  const due = attentionDue(task)

  if (!due) return 'none'

  const days = daysBetween(today, due.date)

  if (days < 0) return 'overdue'
  if (days === 0) return 'today'
  if (days === 1) return 'tomorrow'

  return days < WEEK_DAYS ? 'week' : 'later'
}

/** Задачи корзинами по порядку; пустых корзин нет. Внутри - порядок IDE (по сроку). */
export const bucketsOf = (tasks: readonly TrackerTaskWire[], today: string): BucketGroup[] =>
  BUCKETS.map((bucket) => ({
    bucket,
    tasks: tasks.filter((task) => bucketOf(task, today) === bucket),
  })).filter((group) => group.tasks.length > 0)

/**
 * Плашки проектов для фильтра - по порядку проектов в списке машины, только с открытыми
 * задачами. Проект, которого в списке нет (закрыли и он выпал из недавних), - ключом.
 */
export const projectChipsOf = (
  tasks: readonly TrackerTaskWire[],
  projects: readonly { key: string; name: string }[],
): ProjectChip[] => {
  const counts = new Map<string, number>()

  for (const task of tasks) counts.set(task.projectKey, (counts.get(task.projectKey) ?? 0) + 1)

  const known = projects.filter((project) => counts.has(project.key))
  const unknown = [...counts.keys()].filter((key) => !projects.some((one) => one.key === key))

  return [
    ...known.map((project) => ({
      projectKey: project.key,
      name: project.name,
      count: counts.get(project.key) ?? 0,
    })),
    ...unknown.map((key) => ({ projectKey: key, name: key, count: counts.get(key) ?? 0 })),
  ]
}
