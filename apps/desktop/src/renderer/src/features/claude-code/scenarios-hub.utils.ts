import type { RunState, RunSummary } from '@shared/claude-scenario-runs'
import type { ScenariosView } from '@shared/claude-scenario-view'

import { timetableOf } from './scenarios-hours.utils'
import type { ScenariosBand } from './scenarios.types'
import type { RoadMood } from './ScenarioRoadmap/ScenarioRoadmap.types'

/**
 * Шапка хаба цифрами (ScenariosTab в ACC): счётчики полос, сколько прогоны проекта стоили
 * сегодня. Слова к ним - в компонентах.
 */

/** Счётчик каждой полосы: сценарии на полках, идущие прогоны, ожидающие в очереди, часы. */
export const bandCounts = (
  view: ScenariosView | undefined,
  live: readonly RunSummary[],
  now: number,
): Record<ScenariosBand, number> => ({
  scenarios: view?.scenarios.length ?? 0,
  runs: live.length,
  queue: view?.queue.waiting.length ?? 0,
  schedule: view ? timetableOf(view.schedules, view.scenarios, now).count : 0,
})

/**
 * Во что прогоны проекта обошлись с полуночи. Идущие считаются вместе с законченными: прогон,
 * работающий с девяти, уже потратил то, что говорит, а цифра, признающая ночь только утром,
 * бесполезна, пока ещё можно что-то сделать. Живая сводка свежее дисковой - берётся она.
 */
export const spentToday = (
  runs: readonly RunSummary[],
  live: readonly RunSummary[],
  now: number,
): number => {
  const midnight = new Date(now)

  midnight.setHours(0, 0, 0, 0)

  const since = midnight.getTime()
  const all = [...live, ...runs.filter((run) => !live.some((one) => one.id === run.id))]

  return all
    .filter((run) => run.startedAt >= since)
    .reduce((sum, run) => sum + (Number.isFinite(run.cost) ? run.cost : 0), 0)
}

/** Деньги рядом с полосами - всегда двумя знаками: «$0.00 today», а не «$0.000». */
export const moneyLabel = (usd: number): string => `$${Math.max(0, usd).toFixed(2)}`

/**
 * Слова поломки для подсказки над плашкой: у сводки нет текста ошибки, и место под него в
 * конце фразы («…could not start: ») уходит вместе с двоеточием.
 */
export const failureHint = (text: string): string => text.replace(/[\s:]+$/, '')

/** Что прогон делает на текущей остановке дороги: ждёт человека, стоит на паузе или работает. */
export const roadMood = (state: RunState): RoadMood => {
  if (state === 'blocked') return 'asking'

  return state === 'paused' ? 'paused' : 'working'
}

/** День недели по ISO: 1 - понедельник, 7 - воскресенье (так его держит форма часа). */
export const isoWeekday = (now: number): number => new Date(now).getDay() || 7
