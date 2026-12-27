import type { TrackerCard } from '@shared/tracker'
import type { TrackerSubtask } from '@shared/tracker-subtasks'

export type SubtaskListProps = { card: TrackerCard; today: number }

export type SubtaskRowProps = SubtaskListProps & {
  subtask: TrackerSubtask
  /** День недели, в котором стоит карточка: он уже в шапке, и на строке его нет. */
  day?: string | null | undefined
  /** Чего ждёт, уже сказала полоса ожидания над карточкой. */
  isWaitShown?: boolean | undefined
  /** Следующая на плитке: текст в две строки, остальное - в раскрытом списке и в окне. */
  isShort?: boolean | undefined
}

/** Чего подзадача ждёт и её день - строкой под текстом. */
export type SubtaskFactsProps = Omit<SubtaskRowProps, 'card' | 'isShort'>
