import type { RunState, ScenarioRun } from '@shared/claude-scenario-runs'
import { isRunFinished } from '@shared/claude-scenario-runs'

import type { RoadMood } from '../ScenarioRoadmap/ScenarioRoadmap.types'
import { AHEAD_FITS, PRESENT_AT } from './ScenarioRunView.constants'
import type { RunOpening } from './ScenarioRunView.types'

/**
 * Где открывается лента: на столе итог законченного прогона, ошибка, вопрос и лимит стоят над
 * таймлайном - их читают первыми, и экран тогда наверху. Иначе - у настоящего.
 */
export const openingOf = (
  run: Pick<ScenarioRun, 'state' | 'error' | 'question' | 'limit'>,
): RunOpening =>
  isRunFinished(run.state) || run.error.length > 0 || run.question !== null || Boolean(run.limit)
    ? 'top'
    : 'present'

/**
 * Прокрутка, при которой видно настоящее. end - низ последней начатой строки от начала
 * содержимого; null - не началось ничего (голова читает брифинг), тогда план с первой карточки.
 * Остаток влезает в экран - до самого низа; нет - настоящее на три четверти высоты, а не низ
 * из пунктира проходов, которых ещё не было.
 */
export const presentScroll = (
  end: number | null,
  scrollHeight: number,
  clientHeight: number,
): number => {
  const most = Math.max(0, scrollHeight - clientHeight)

  if (end === null) return 0
  if (scrollHeight - end <= clientHeight * AHEAD_FITS) return most

  return Math.min(most, Math.max(0, end - clientHeight * PRESENT_AT))
}

/** Что прогон делает на текущей остановке дороги: вопрос - ждёт человека, конец - настоящего нет. */
export const roadMoodOf = (state: RunState): RoadMood => {
  if (isRunFinished(state)) return 'over'
  if (state === 'blocked') return 'asking'

  return state === 'paused' ? 'paused' : 'working'
}
