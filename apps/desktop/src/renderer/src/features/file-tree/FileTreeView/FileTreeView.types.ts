import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'

import type { FileMove, EntryKind } from '@shared/file-ops'
import type { Project } from '@shared/workspace'

import type { TreeItem, TreePlace, TreeTarget } from '../file-tree.types'
import type { REVEAL_LABEL } from '../../../state/reveal.constants'

/** Где открыто меню правой кнопки: над чем действие и у чего встать (строка или точка нажатия). */
export type TreeMenuTarget = { target: TreeTarget; anchor: HTMLElement } | null

/** Окно поверх дерева: имя нового, новое имя, перенос вырезанного, корзина. */
export type TreeDialog =
  | { kind: 'create'; parent: string; entry: EntryKind }
  | { kind: 'rename'; item: TreeItem }
  | { kind: 'move'; moves: FileMove[]; label: 'paste' | 'move' }
  | { kind: 'trash'; paths: string[]; isDirectory: boolean }
  | null

/** Действие над строками - из меню или клавишей. */
export type TreeCommand =
  | 'newFile'
  | 'newFolder'
  | 'cut'
  | 'copy'
  | 'paste'
  | 'duplicate'
  | 'copyPath'
  | 'reveal'
  | 'rename'
  | 'trash'
  | 'history'
  | 'favorite'
  | 'unfavorite'

/** Клавиши дерева без пункта меню: отмена, повтор, выделить всё, снять выделение. */
export type TreeKeyAction = 'undo' | 'redo' | 'selectAll' | 'deselect'

/** Ход по строкам стрелками и Home/End; extend - растянуть выделение от опоры (⇧). */
export type TreeStep = { to: 'up' | 'down' | 'left' | 'right' | 'home' | 'end'; extend: boolean }

/**
 * Подпись пункта меню в en.json: свой у дерева (корзина на Windows - свои слова), общий - у
 * «показать в Finder».
 */
export type TreeMenuLabel =
  | `fileTree.menu.${Exclude<TreeCommand, 'trash' | 'reveal'> | 'delete' | 'deleteWindows'}`
  | typeof REVEAL_LABEL

/** Иконка пункта и подсказка клавиши: на Windows бывает своя (Delete) или нет никакой. */
export type CommandLook = { icon: LucideIcon; keys?: string; windowsKeys?: string | null }

/** Пояснение окна корзины в en.json: что уходит и где его потом искать. */
export type TrashNoteKey = `fileTree.trash.${'file' | 'folder' | 'many'}Note${'' | 'Windows'}`

export type ProjectTreeProps = { project: Project }

export type TreePaneProps = {
  place: TreePlace
  header: ReactNode
  /** Строки дерева - или то, что на их месте, пока их нет. */
  children: ReactNode
}

export type TreeHeaderProps = { projectId: string }

export type CollapseAllButtonProps = { treeId: string }

export type TreeMenuProps = {
  projectId: string
  menu: TreeMenuTarget
  /** Есть ли пункт у этого места. */
  isAllowed: (command: TreeCommand, target: TreeTarget) => boolean
  onCommand: (command: TreeCommand, target: TreeTarget) => void
  onClose: () => void
}

export type CreateDialogProps = {
  place: TreePlace
  parent: string
  entry: EntryKind
  onClose: () => void
}

export type RenameDialogProps = { place: TreePlace; item: TreeItem; onClose: () => void }

export type MoveDialogProps = {
  place: TreePlace
  moves: FileMove[]
  /** Откуда перенос: вставка вырезанного (уходит из буфера) или строки, брошенные мышью. */
  label: 'paste' | 'move'
  onClose: () => void
}

export type TrashDialogProps = {
  place: TreePlace
  paths: string[]
  /** Одна папка - «всё внутри уйдёт тоже». */
  isDirectory: boolean
  onClose: () => void
}

export type ReferencesSwitchProps = {
  projectId: string
  /** Переносы, для которых искать ссылки; null - имя ещё не годится, искать нечего. */
  moves: FileMove[] | null
  checked: boolean
  onChange: (checked: boolean) => void
}
