import type { RefObject } from 'react'

import type { DraftChip, DraftToken } from '@shared/claude-draft'

import type { DraftEdit } from './draft.types'
import type { ChipRegistry } from './field-chips'
import type { CommandEntry } from './slash.types'

/** Что полю ввода нужно снаружи: куски из черновика и куда сообщать правки. */
export type FieldOptions = {
  tokens: DraftToken[]
  onChange: (tokens: DraftToken[], edit: DraftEdit) => void
  /** Сколько картинок уже ушло в разговоре: номера новых продолжают счёт. */
  imageBase: number
  /** Знакомые команды: набранное имя с пробелом становится чипом, только если команда есть. */
  commands: readonly CommandEntry[]
  /** Класс узла чипа - стили чипов живут у поля. */
  chipClassName: string
}

/** Поле ввода с чипами: узел, чипы и правки, которые делает код, а не набор. */
export type Field = {
  fieldRef: RefObject<HTMLDivElement | null>
  registry: ChipRegistry
  /** Заменить содержимое целиком - шагом истории отмен; edit - откуда правка (по умолчанию рука). */
  applyTokens: (next: DraftToken[], edit?: DraftEdit) => void
  /** Прочитать поле (с перенумерацией картинок) и сообщить правку. */
  commit: (boundary?: boolean) => void
  /** Перечитать поле без шага отмены: чип узнал свой путь на диске. */
  refresh: () => void
  /** Набранная команда с пробелом - в чип; true - поле пересобрано. */
  captureTyped: (next: DraftToken[]) => boolean
  readTokens: () => DraftToken[]
  undo: () => void
  redo: () => void
  clearChipSelection: () => void
  /** Клавиша для подсвеченного чипа или стрелка, упёршаяся в чип; true - обработана. */
  handleChipKey: (event: KeyboardEvent) => boolean
  handleInput: (event: Event) => void
  handleCompositionEnd: () => void
}

/** Вставка в место каретки: чип, текст или куски из буфера. */
export type FieldInsert = {
  insertChip: (chip: DraftChip) => void
  insertText: (text: string) => void
  insertTokens: (tokens: readonly DraftToken[]) => void
  /** Подстановка из подсказки «@»: «@запрос» заменяется чипом файла или папки. */
  insertFileReference: (path: string) => void
}
