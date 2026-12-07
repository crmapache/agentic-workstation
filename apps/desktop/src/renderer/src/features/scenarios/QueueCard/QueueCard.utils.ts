import type { QueueItem } from '@shared/scenario-queues'
import { isItemOver } from '@shared/scenario-queues'
import type { RunSummary } from '@shared/scenario-runs'

/**
 * Сводка прогона строки - её цифры у правого края: идущему - живая (liveOf), прошедшему - из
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
