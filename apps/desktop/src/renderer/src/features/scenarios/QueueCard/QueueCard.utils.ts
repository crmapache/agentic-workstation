import type { QueueItem, ScenarioQueue } from '@shared/scenario-queues'
import { isItemOver } from '@shared/scenario-queues'
import type { RunSummary } from '@shared/scenario-runs'
import { isRunAsking } from '@shared/scenario-runs'

import { runWorked } from '@agentic-workstation/feed-rules/run-clock'
import type { ProgressStepTone } from '@agentic-workstation/ui/ProgressBar.types'

import { roadMood } from '../scenarios-queues.utils'
import { stopLook } from '../scenarios-road.utils'
import type { ItemStop, QueueTotals } from './QueueCard.types'

/**
 * Сводка прогона строки - её цифры за состоянием: идущему - живая (liveOf), прошедшему - из
 * истории проекта по его runId. Ждущему и пометке - нет; прогон уже стёрт из истории - тоже нет,
 * и цифр у строки просто не будет.
 */
export const itemRunOf = (
  item: QueueItem,
  live: RunSummary | undefined,
  runs: readonly RunSummary[],
): RunSummary | undefined => {
  if (item.state === 'running') return live
  if (!item.runId || !isItemOver(item.state)) return undefined

  return runs.find((run) => run.id === item.runId)
}

/**
 * Итог очереди (ADR 0231): пометки (карточки трекера без сценария) не работа очереди и в счёт не
 * идут. Время, токены и деньги - сумма прогонов строк, которые есть (itemRunOf): идущий - живой,
 * его часы тикают вместе с итогом.
 */
export const queueTotals = (
  queue: ScenarioQueue,
  live: RunSummary | undefined,
  runs: readonly RunSummary[],
  now: number,
): QueueTotals => {
  const items = queue.items.filter((item) => !item.placeholder)
  const done = items.filter((item) => item.state === 'done').length
  const started = items.flatMap((item) => itemRunOf(item, live, runs) ?? [])

  return {
    done,
    total: items.length,
    worked: started.reduce((sum, run) => sum + runWorked(run, now), 0),
    tokens: started.reduce((sum, run) => sum + run.tokens, 0),
    cost: started.reduce((sum, run) => sum + run.cost, 0),
  }
}

/**
 * Тон куска строки в полосе хода очереди - её состояние, как у метки: сделана - зелёным, идёт
 * сама - жёлтым, ждёт человека - оранжевым, не сделана - красным, стоит (остановлена,
 * пропущена, на паузе) - серым, ещё не начата - дорожкой.
 */
export const stepToneOf = (item: QueueItem, live: RunSummary | undefined): ProgressStepTone => {
  switch (item.state) {
    case 'done':
      return 'success'
    case 'failed':
      return 'danger'
    case 'stopped':
    case 'skipped':
      return 'neutral'
    case 'waiting':
      return 'rest'
    case 'running':
      if (live && isRunAsking(live)) return 'accent'

      return live?.state === 'paused' ? 'neutral' : 'warning'
  }
}

/**
 * Кружок строки (ADR 0231) - те же остановки, что у дороги карточек прогона: сделанная - галочка,
 * не сделанная - крестик, пропущенная и пометка - пунктир, ждущая - номер. Идущая - рамкой тона
 * того, что прогон делает; остановленная - номер ярче в пунктире. Ждущая, с которой очередь
 * пойдёт дальше (isFocus), - номер ярче в серой рамке: очередь стоит на ней.
 */
export const itemStopOf = (
  item: QueueItem,
  live: RunSummary | undefined,
  isFocus: boolean,
): ItemStop => {
  if (item.placeholder) return { look: 'skipped', here: undefined }
  if (item.state === 'running') return { look: 'open', here: roadMood(live?.state ?? 'starting') }
  if (item.state === 'stopped') return { look: 'stopped', here: undefined }

  const look = stopLook(item.state)

  return { look, here: isFocus && look === 'ahead' ? 'paused' : undefined }
}
