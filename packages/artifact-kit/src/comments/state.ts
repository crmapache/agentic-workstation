import type { Lang } from '../schema/plain.ts'
import type { InterfaceWords } from '../words/interface.ts'
import type { Anchors } from './anchors.ts'
import type { Place, Thread, CommentsHost } from './thread.ts'

/** Черновик новой ветки живёт под этим именем рядом с id настоящих. */
export const NEW = 'new'

/** Общее состояние слоя. Части слоя (карточки, метки, указатель) меняют его и зовут draw(). */
export interface Layer {
  host: CommentsHost
  isOwner: boolean
  anchors: Anchors
  /** Документ страницы: от него меряются места меток, контура и кнопок. */
  doc: HTMLElement
  /** Место для них самих: стоит ровно под документом и на размер страницы не влияет. */
  ground: HTMLElement
  lang: Lang
  w: InterfaceWords
  threads: Thread[]
  open: boolean
  /** Показывать метки на странице. */
  shown: boolean
  tab: 'open' | 'done'
  /** id ветки, NEW или ничего. */
  active: string | null
  draft: Place | null
  texts: Record<string, string>
  name: string
  renaming: boolean
  /** У какой ветки спросили «удалить всю?». */
  asking: string | null
  /** Номер блока, который выбирают клавишами или пальцем; -1 - не выбирают. */
  picking: number
  /** Ветки, чьи последние слова не ушли. */
  failed: Set<string>

  draw: () => void
  keep: () => void
  focus(id: string, isField?: boolean): void
  release: () => void
  start(at: Place): void
  dropDraft: () => void
  scrollTo(at: Place): void
  /** Послать новые слова и показать их сразу, не дожидаясь ответа. */
  send(id: string, text: string): void
  /** Поправить список сразу и сказать хозяину. Отказ - вернуть, как было. */
  change(edit: (threads: Thread[]) => Thread[], tell: () => Promise<void>): void
}
