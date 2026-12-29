import type { TrackerSortFailure } from '@shared/tracker-sort'

/** Плашка сортировки над задачами группы; нет сортировки - ничего. */
export type SortNoticeProps = {
  groupId: string
  /** Узкий день с мелкими карточками: короткие слова без значка, у отказа - кнопки знаками. */
  compact?: boolean | undefined
}

export type SortClockProps = { since: number; compact: boolean }

export type SortFailedProps = {
  failure: TrackerSortFailure
  compact: boolean
  onRetry: () => void
  onClose: () => void
}
