import type { DraftChip, DraftToken, ImproveFailure } from '@shared/claude-draft'

/** Черновик для переписчика: текст с маркерами, их пояснения, сами вложения и команда. */
export type ImproveDraft = {
  draft: string
  attachments: string[]
  chips: DraftChip[]
  /** Команда в начале не переписывается и возвращается перед ответом как была. */
  command: DraftChip | null
}

/**
 * Что вкладка знает о своих переписываниях между нажатиями. source - что переписывают
 * все нажатия цепочки; attempts - варианты, мимо которых прошли; before - поле, каким
 * его оставил человек (туда ведёт возврат); applied - в поле стоит нетронутый вариант.
 */
export type ImproveChain = {
  source: ImproveDraft
  attempts: string[]
  before: DraftToken[]
  applied: boolean
}

/** Почему переписывание не вышло: код главного процесса или «черновик ушёл вперёд». */
export type ImproveNote = ImproveFailure | 'changed'

/** Состояние кнопки на вкладке: идёт ли запуск, цепочка и последняя неудача. */
export type ImproveState = {
  running: boolean
  chain: ImproveChain | undefined
  note: ImproveNote | null
}
