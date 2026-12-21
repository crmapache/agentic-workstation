/** Приоритет карточки, как в Todoist: 1 - самый срочный, 4 - без приоритета. */
export type CardPriority = 1 | 2 | 3 | 4

/**
 * Форма карточки на телефоне: строки полей и срок датой и временем (пусто - нет). Что из этого
 * уйдёт в IDE, решает changedFields: только тронутое и только то, что телефону можно править.
 */
export type CardForm = {
  title: string
  subtitle: string
  description: string
  /** «YYYY-MM-DD»; пусто - без срока. */
  date: string
  /** «HH:MM»; пусто - весь день. */
  time: string
  priority: CardPriority
  doing: boolean
}

/** Какие тексты можно править: доехавшие ровно такими, как в IDE (TrackerCardWire.exact). */
export type CardExact = { title: boolean; subtitle: boolean; description: boolean }
