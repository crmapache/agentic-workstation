import type { TrackerCard, TrackerBoard } from '@shared/tracker'

import type { TrackerSending } from '../tracker.types'

export type SendModalProps = {
  sending: TrackerSending
  /** Доска: что уйдёт, зависит и от выбранной очереди (пометки, уже стоявшие в ней, не идут). */
  board: TrackerBoard
}

export type CardListProps = {
  sending: TrackerSending
  /** Карточки, которые уйдут, по порядку очереди; без сценария - пометками. */
  cards: readonly TrackerCard[]
  /** Ждут то, что очередь не сделает раньше них (ADR 0230): останутся на доске. */
  waiting: readonly TrackerCard[]
  /** Заголовок группы (или карточки) - подпись над списком. */
  title: string
}

/** index - место в очереди; null - карточка ждёт и в очередь не уйдёт. */
export type CardRowProps = { card: TrackerCard; index: number | null }

export type FolderTurnProps = {
  /** Кого новая очередь будет ждать - именами одной строкой. */
  names: string
  /** Очередь, что держит папку на недоделанном (сама она папку не отпустит); null - таких нет. */
  unfinished: string | null
  alongside: boolean
  onAlongside: (alongside: boolean) => void
}
