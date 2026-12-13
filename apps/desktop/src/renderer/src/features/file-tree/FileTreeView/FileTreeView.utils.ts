import type { KeyboardEvent } from 'react'

import type { FileMove } from '@shared/file-ops'

import { ROW_NOTE, ROW_PATH, ROW_DIRECTORY } from '../file-tree.constants'
import type { TreeItem, TreeTarget } from '../file-tree.types'
import { topmost } from '../file-tree.utils'
import { isAltCommand } from '../../../lib/keys'
import { splitPath } from '../../../lib/path.utils'
import { IS_MAC } from '../../../lib/platform'
import { REVEAL_LABEL } from '../../../state/reveal.constants'
import { ROOT_ITEM, SINGLE_ONLY, COMMAND_LOOK, ON_SELECTION } from './FileTreeView.constants'
import type {
  TreeStep,
  TreeCommand,
  TrashNoteKey,
  TreeKeyAction,
  TreeMenuLabel,
} from './FileTreeView.types'

type Stroke = Pick<KeyboardEvent, 'key' | 'code' | 'metaKey' | 'altKey' | 'shiftKey' | 'ctrlKey'>

/**
 * Строка дерева под элементом (кнопка строки или что-то в ней); строка «Empty folder» - её папка:
 * вставить в пустую папку - первое, что с ней делают. Не строка - null.
 */
export const itemOf = (element: Element | null): { item: TreeItem; row: HTMLElement } | null => {
  const row = element?.closest<HTMLElement>(`[${ROW_PATH}]`)
  const path = row?.getAttribute(ROW_PATH)

  if (row && path !== null && path !== undefined) {
    return { item: { path, isDirectory: row.hasAttribute(ROW_DIRECTORY) }, row }
  }

  const note = element?.closest<HTMLElement>(`[${ROW_NOTE}]`)
  const folder = note?.getAttribute(ROW_NOTE)

  return note && folder ? { item: { path: folder, isDirectory: true }, row: note } : null
}

/** Над чем действие: выделенный набор, если строка под фокусом в нём, иначе она сама; без строки - корень. */
export const targetOf = (selected: readonly string[], focused: TreeItem | null): TreeTarget =>
  focused
    ? { at: focused, paths: selected.includes(focused.path) ? topmost(selected) : [focused.path] }
    : { at: ROOT_ITEM, paths: [] }

/** Есть ли действие у этого места: корень проекта не вырезают и не удаляют, имя - у одного. */
export const allows = (command: TreeCommand, { at, paths }: TreeTarget): boolean =>
  !(ON_SELECTION.has(command) && paths.length === 0) &&
  !(SINGLE_ONLY.has(command) && paths.length > 1) &&
  !(command === 'rename' && at.path === '')

/** Куда ложится новое и вставленное: в саму папку, а у файла - рядом с ним. */
export const directoryOf = (item: TreeItem): string =>
  item.isDirectory ? item.path : splitPath(item.path).folder

/** Куда ляжет брошенное мышью: в папку под курсором, у файла - в его папку, мимо строк - в корень. */
export const dropDirectoryOf = (item: TreeItem | null): string => (item ? directoryOf(item) : '')

/** Путь с новым именем в той же папке. */
export const renamedPath = (path: string, name: string): string => {
  const parent = splitPath(path).folder

  return parent ? `${parent}/${name}` : name
}

/** Переносы вырезанного в папку directory; уже лежащее там - не перенос. */
export const pastedMoves = (paths: readonly string[], directory: string): FileMove[] =>
  paths
    .map((from) => {
      const { name } = splitPath(from)

      return { from, to: directory ? `${directory}/${name}` : name }
    })
    .filter(({ from, to }) => from !== to)

/** Длина имени без расширения: при переименовании выделено оно, как в WebStorm и Finder. */
export const stemLength = (name: string, isDirectory: boolean): number => {
  const dot = name.lastIndexOf('.')

  return isDirectory || dot <= 0 ? name.length : dot
}

/** Пояснение окна корзины: одна папка, один файл или набор - и корзина своей системы. */
export const trashNoteKey = (count: number, isDirectory: boolean, mac = IS_MAC): TrashNoteKey => {
  const kind = count > 1 ? 'many' : isDirectory ? 'folder' : 'file'

  return mac ? `fileTree.trash.${kind}Note` : `fileTree.trash.${kind}NoteWindows`
}

/** Подпись пункта меню: корзина на Windows зовётся по-своему, Finder - общей подписью IDE. */
export const commandLabel = (command: TreeCommand): TreeMenuLabel => {
  if (command === 'trash') return IS_MAC ? 'fileTree.menu.delete' : 'fileTree.menu.deleteWindows'
  if (command === 'reveal') return REVEAL_LABEL

  return `fileTree.menu.${command}`
}

/** Клавиши пункта в записи мака; на Windows - свои, как в Проводнике, или никаких. */
export const commandKeys = (command: TreeCommand, mac = IS_MAC): string | undefined => {
  const { keys, windowsKeys } = COMMAND_LOOK[command]

  return mac || windowsKeys === undefined ? keys : (windowsKeys ?? undefined)
}

/**
 * Клавиша дерева - как в Finder, WebStorm и Проводнике (ADR 0189). Нажатие - в записи мака
 * (withMacKeys: Ctrl Windows здесь - ⌘). ⌘C, ⌘X, ⌘V - системный буфер; ⌘D - дублировать (на
 * Windows Ctrl+D - в корзину, как в Проводнике); ⌘N и ⇧⌘N - новый файл и папка; ⌥⌘C - путь;
 * ⇧F6 и F2 - имя; ⌘⌫ и Delete - в корзину; ⌥⌘R - показать в Finder; ⌘Z, ⇧⌘Z (и Ctrl+Y на
 * Windows) - отмена и повтор; ⌘A - всё, Esc - снять выделение. Остальное - не дерева.
 */
export const treeShortcut = (event: Stroke, mac = IS_MAC): TreeCommand | TreeKeyAction | null => {
  const { key, code, metaKey, altKey, shiftKey, ctrlKey } = event

  if (ctrlKey) return null
  if (key === 'F2' || (key === 'F6' && shiftKey)) return 'rename'
  if (key === 'Delete' || (key === 'Backspace' && metaKey && !shiftKey && !altKey)) return 'trash'
  if (key === 'Escape' && !metaKey && !altKey) return 'deselect'
  // ⌥⌘C и ⌥⌘R на маке, Alt+C и Alt+R на Windows (isAltCommand).
  if (code === 'KeyC' && !shiftKey && isAltCommand(event)) return 'copyPath'
  if (code === 'KeyR' && !shiftKey && isAltCommand(event)) return 'reveal'
  if (!metaKey || altKey) return null
  if (code === 'KeyZ') return shiftKey ? 'redo' : 'undo'
  if (code === 'KeyN') return shiftKey ? 'newFolder' : 'newFile'
  if (shiftKey) return null
  if (code === 'KeyY' && !mac) return 'redo'
  if (code === 'KeyD') return mac ? 'duplicate' : 'trash'

  return code === 'KeyC'
    ? 'copy'
    : code === 'KeyX'
      ? 'cut'
      : code === 'KeyV'
        ? 'paste'
        : code === 'KeyA'
          ? 'selectAll'
          : null
}

/**
 * Куда ведёт ход со строки at (−1 - фокус не на строке): индекс строки; null - хода нет (→ у
 * файла и у пустой папки, ← у строки корня).
 */
export const stepIndex = (
  to: TreeStep['to'],
  at: number,
  paths: readonly string[],
): number | null => {
  const path = paths[at]

  if (to === 'down') return Math.min(at + 1, paths.length - 1)
  if (to === 'up') return Math.max(at - 1, 0)
  if (to === 'home') return 0
  if (to === 'end') return paths.length - 1
  if (path === undefined) return null
  if (to === 'right') return paths[at + 1]?.startsWith(`${path}/`) ? at + 1 : null

  const parent = splitPath(path).folder
  const index = parent ? paths.indexOf(parent) : -1

  return index < 0 ? null : index
}

const STEPS: Readonly<Record<string, TreeStep['to']>> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  Home: 'home',
  End: 'end',
}

/** Ход по строкам: стрелки, Home и End; ⇧ - растянуть выделение. С ⌘ и ⌥ - не ход дерева. */
export const treeStep = (event: Stroke): TreeStep | null => {
  const to = STEPS[event.key]

  if (!to || event.metaKey || event.altKey || event.ctrlKey) return null

  return {
    to,
    extend: event.shiftKey && (to === 'up' || to === 'down' || to === 'home' || to === 'end'),
  }
}
