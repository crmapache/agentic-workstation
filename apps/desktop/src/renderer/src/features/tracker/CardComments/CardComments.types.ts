import type { ReactNode } from 'react'

import type { TrackerDue, TrackerCard } from '@shared/tracker'
import type {
  TrackerFile,
  TrackerComment,
  TrackerResolution,
  TrackerStagedFile,
} from '@shared/tracker-comments'

export type CardCommentsProps = { card: TrackerCard }

/** Правка комментария на месте: текст, какие файлы убрать и срок пункта (undefined - не трогать). */
export type CommentEdit = { text: string; removeFileIds: string[]; due?: TrackerDue | null }

/**
 * Что можно сделать с комментарием в логе: править на месте, удалить с «Undo», а с прежним открытым
 * пунктом (ADR 0237) - решить с пояснением, открыть решённый снова, оставить записью лога.
 */
export type CommentActions = {
  edit: () => void
  cancel: () => void
  save: (edit: CommentEdit) => void
  remove: () => void
  resolve: (text: string) => void
  reopen: () => void
  makeLog: () => void
}

export type CommentItemProps = {
  comment: TrackerComment
  editing: boolean
  today: number
  actions: CommentActions
}

/** Сделанная запись строкой; children - она же целиком, когда раскрыта. */
export type DoneCommentProps = {
  comment: TrackerComment
  expanded: boolean
  onToggle: () => void
  children: ReactNode
}

/** Метка пункта в шапке комментария: открыт (со сроком) или решён. */
export type CommentStatusProps = { comment: TrackerComment; today: number }

/** Пояснение решения пункта перед «решено»: цитата ответа, ссылка. */
export type CommentResolveProps = { onCancel: () => void; onResolve: (text: string) => void }

/** Строка решения под решённым пунктом: кто, когда и как. */
export type ResolutionLineProps = { resolution: TrackerResolution }

/** Файлы комментария: картинки превью, остальное - плашками; removable - крестик убрать. */
export type CommentFilesProps = {
  files: readonly TrackerFile[]
  onRemove?: ((fileId: string) => void) | undefined
}

export type CommentPictureProps = {
  file: TrackerFile
  onOpen: () => void
  onRemove?: (() => void) | undefined
}

export type CommentFileChipProps = {
  file: Pick<TrackerFile, 'id' | 'name' | 'size'> & Partial<Pick<TrackerFile, 'state'>>
  /** Открыть своей программой; у ещё не приложенного файла - нет. */
  onOpen?: (() => void) | undefined
  onRemove?: (() => void) | undefined
}

/** Поле нового комментария: текст, приложенные файлы и отправка. */
export type CommentComposerProps = { cardId: string }

/** Правка комментария на месте: текст, какие файлы убрать и у пункта - срок. */
export type CommentEditorProps = {
  comment: TrackerComment
  today: number
  onCancel: () => void
  onSave: (edit: CommentEdit) => void
}

/** Положенный в папку трекера, но ещё не приложенный файл - плашка над полем. */
export type StagedFile = TrackerStagedFile
