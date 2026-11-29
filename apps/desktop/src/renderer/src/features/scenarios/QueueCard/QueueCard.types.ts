import type { ProviderId } from '@shared/providers'
import type { RunsOn, QueueHold, QueueItem, ScenarioQueue } from '@shared/scenario-queues'
import type { RunSummary } from '@shared/scenario-runs'

import type { QueueRest } from '../scenarios-queue-hours.utils'
import type { QueueStatus } from '../scenarios-queues.utils'
import type { FolderWait } from '../../../state/queue-folder.utils'

export type QueueCardProps = {
  queue: ScenarioQueue
  /** Сводка идущего прогона очереди (liveOf); нет - ничего не идёт или сводка ещё не пришла. */
  live?: RunSummary | undefined
  /** Ждёт своей очереди к папке проекта (folderWaitOf); нет - не ждёт. */
  wait?: FolderWait | null | undefined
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

export type QueueItemsProps = { queue: ScenarioQueue; live: RunSummary | undefined }

export type QueueItemChipProps = {
  queue: ScenarioQueue
  item: QueueItem
  /** Место в очереди с единицы. */
  number: number
  live: RunSummary | undefined
}

/** Модель элемента очереди и её уровни усилия - один чип строки (runsOnChips). */
export type RunsOnChip = { model: string; efforts: string[] }

export type QueueItemRunsOnProps = { provider: ProviderId; runsOn: readonly RunsOn[] }

export type QueueItemMenuProps = {
  queue: ScenarioQueue
  item: QueueItem
  /** Первый и последний среди ждущих: выше и ниже двигать некуда. */
  isFirst: boolean
  isLast: boolean
}

export type QueueRunningProps = {
  queue: ScenarioQueue
  /** Идущий элемент: в его строке и рисуется прогон. */
  item: QueueItem
  /** Сводка прогона; нет - прогон только поднимается, и показывать пока нечего, кроме кнопок. */
  live: RunSummary | undefined
}

export type RunControlsProps = QueueRunningProps

export type RunReadingsProps = { live: RunSummary }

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
