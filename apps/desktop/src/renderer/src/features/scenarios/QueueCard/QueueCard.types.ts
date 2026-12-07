import type { QueueHold, QueueItem, ScenarioQueue } from '@shared/scenario-queues'
import type { RunSummary } from '@shared/scenario-runs'

import type { QueueRest } from '../scenarios-queue-hours.utils'
import type { QueueGoOn, QueueStatus } from '../scenarios-queues.utils'
import type { FolderWait } from '../../../state/queue-folder.utils'

export type QueueCardProps = {
  queue: ScenarioQueue
  /** Сводка идущего прогона очереди (liveOf); нет - ничего не идёт или сводка ещё не пришла. */
  live?: RunSummary | undefined
  /** Ждёт своей очереди к папке проекта (folderWaitOf); нет - не ждёт. */
  wait?: FolderWait | null | undefined
  /** Прогоны проекта из истории: по ним цифры у прошедших строк; нет - цифр у них нет. */
  runs?: readonly RunSummary[] | undefined
}

export type QueueHeaderProps = {
  queue: ScenarioQueue
  /** Состояние очереди меткой; null - его говорит строка идущего элемента. */
  status: QueueStatus | null
  isRenaming: boolean
  onRenaming: (isRenaming: boolean) => void
}

export type QueueNameProps = Omit<QueueHeaderProps, 'status'>

export type QueueNameFieldProps = { queue: ScenarioQueue; onDone: () => void }

export type QueueBadgesProps = {
  queue: ScenarioQueue
  /** null - метки состояния нет: его говорит строка идущего элемента. */
  status: QueueStatus | null
}

export type QueueMenuProps = { queue: ScenarioQueue; onRename: () => void }

export type QueueItemsProps = {
  queue: ScenarioQueue
  live: RunSummary | undefined
  runs: readonly RunSummary[]
}

export type QueueItemChipProps = {
  queue: ScenarioQueue
  item: QueueItem
  /** Место в очереди с единицы. */
  number: number
  /** Сводка прогона строки (itemRunOf): живая у идущего, из истории у прошедшего. */
  run: RunSummary | undefined
  /** Очередь пойдёт дальше с этой строки - кнопка Continue; null - не с неё. */
  goOn: QueueGoOn | null
}

export type QueueItemActionsProps = {
  queue: ScenarioQueue
  item: QueueItem
  /** Сводка идущего прогона; нет - строка не идёт или прогон только поднимается. */
  live: RunSummary | undefined
  goOn: QueueGoOn | null
}

export type QueueItemEndProps = {
  queue: ScenarioQueue
  item: QueueItem
  run: RunSummary | undefined
}

export type QueueItemMenuProps = {
  queue: ScenarioQueue
  item: QueueItem
  /** Первый и последний среди ждущих: выше и ниже двигать некуда. */
  isFirst: boolean
  isLast: boolean
}

export type QueueRunningProps = {
  queue: ScenarioQueue
  /** Сводка идущего прогона: строка рисует его, только когда она пришла. */
  live: RunSummary
}

export type RunControlsProps = {
  queue: ScenarioQueue
  item: QueueItem
  /** Сводка прогона; нет - прогон только поднимается, и держать и обрывать ещё нечего. */
  live: RunSummary | undefined
}

export type RunReadingsProps = { run: RunSummary }

export type QueueHoldProps = { queue: ScenarioQueue; hold: QueueHold }

export type QueueRestProps = { queueId: string; why: QueueRest }

export type QueueTurnProps = { queue: ScenarioQueue; wait: FolderWait }

export type AlongsideDialogProps = { queue: ScenarioQueue; wait: FolderWait; onClose: () => void }

export type QueueAddProps = { queueId: string }

export type StopRunDialogProps = {
  queue: ScenarioQueue
  item: QueueItem
  runId: string
  onClose: () => void
}

export type CloseQueueDialogProps = { queue: ScenarioQueue; onClose: () => void }
