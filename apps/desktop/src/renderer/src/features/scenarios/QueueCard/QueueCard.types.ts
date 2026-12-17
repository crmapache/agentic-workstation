import type { QueueHold, QueueItem, ScenarioQueue } from '@shared/scenario-queues'
import type { RunSummary } from '@shared/scenario-runs'

import type { QueueRest } from '../scenarios-queue-hours.utils'
import type { QueueGoOn, QueueStatus } from '../scenarios-queues.utils'
import type { RoadMood } from '../ScenarioRoadmap/ScenarioRoadmap.types'
import type { StopLook } from '../ScenarioStop/ScenarioStop.types'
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
  live: RunSummary | undefined
  runs: readonly RunSummary[]
  /** Состояние очереди меткой; null - его говорит раскрытая строка идущего элемента. */
  status: QueueStatus | null
  isFolded: boolean
  isRenaming: boolean
  onRenaming: (isRenaming: boolean) => void
  onToggle: () => void
}

export type QueueNameProps = Pick<QueueHeaderProps, 'queue' | 'isRenaming' | 'onRenaming'>

export type QueueFoldProps = Pick<QueueHeaderProps, 'queue' | 'isFolded' | 'onToggle'>

export type QueueProgressProps = Pick<QueueHeaderProps, 'queue' | 'live' | 'runs'>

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
  /** С какой строки очередь пойдёт дальше (goOnOf); null - ни с какой: идёт или нечему. */
  goOn: QueueGoOn | null
}

export type QueueItemChipProps = {
  queue: ScenarioQueue
  item: QueueItem
  /** Место в очереди с единицы. */
  number: number
  /** Сводка прогона строки (itemRunOf): живая у идущего, из истории у прошедшего. */
  run: RunSummary | undefined
  /** Сделана, и следующая тоже: рельс от её кружка вниз - цвета галочек. */
  isPassed: boolean
  /** Очередь пойдёт дальше с этой строки - кнопка Continue; null - не с неё. */
  goOn: QueueGoOn | null
}

export type QueueItemStateProps = { item: QueueItem; run: RunSummary | undefined }

export type QueueItemActionsProps = {
  queue: ScenarioQueue
  item: QueueItem
  goOn: QueueGoOn | null
}

export type QueueItemEndProps = { queue: ScenarioQueue; item: QueueItem }

export type QueueItemMenuProps = {
  queue: ScenarioQueue
  item: QueueItem
  /** Первый и последний среди ждущих: выше и ниже двигать некуда. */
  isFirst: boolean
  isLast: boolean
}

export type QueueFocusProps = {
  queue: ScenarioQueue
  item: QueueItem
  /**
   * Сводка прогона строки: у идущей - живая (нет - прогон только поднимается: этап пустой,
   * дороги ещё нет), у вставшей - из истории (нет - прогон стёрт или ещё не начинался).
   */
  run: RunSummary | undefined
  goOn: QueueGoOn | null
}

export type QueueFocusRoadProps = { run: RunSummary; isRunning: boolean }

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

/** Итог очереди для шапки: сколько сценариев сделано из скольких, время, токены и деньги. */
export type QueueTotals = {
  done: number
  total: number
  worked: number
  tokens: number
  cost: number
}

/** Кружок строки на рельсе очереди: как он выглядит и что делает, если очередь стоит на нём. */
export type ItemStop = { look: StopLook; here: RoadMood | undefined }
