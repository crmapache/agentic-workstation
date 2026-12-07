import type { KeyboardEvent } from 'react'

import { ROW_PATH, ROW_DIRECTORY } from '../file-tree.constants'
import { isAltCommand } from '../../../lib/keys'
import { splitPath } from '../../../lib/path.utils'
import { IS_MAC } from '../../../lib/platform'
import { REVEAL_LABEL } from '../../../state/reveal.constants'
import { NOT_ON_ROOT, DIRECTORY_ONLY } from './FileTreeView.constants'
import type { TreeItem, TreeCommand, TreeMenuLabel } from './FileTreeView.types'

/** Строка дерева под элементом (кнопка строки или что-то в ней); не строка - null. */
export const itemOf = (element: Element | null): { item: TreeItem; row: HTMLElement } | null => {
  const row = element?.closest<HTMLElement>(`[${ROW_PATH}]`)
  const path = row?.getAttribute(ROW_PATH)

  return row && path !== null && path !== undefined
    ? { item: { path, isDirectory: row.hasAttribute(ROW_DIRECTORY) }, row }
    : null
}

/** Есть ли действие у этого места: создать - в папке, корень проекта не вырезают и не удаляют. */
export const allows = (command: TreeCommand, item: TreeItem): boolean =>
  !(DIRECTORY_ONLY.has(command) && !item.isDirectory) &&
  !(NOT_ON_ROOT.has(command) && item.path === '')

/** Куда ложится новое и вставленное: в саму папку, а у файла - рядом с ним. */
export const directoryOf = (item: TreeItem): string =>
  item.isDirectory ? item.path : splitPath(item.path).folder

/** Путь с новым именем в той же папке. */
export const renamedPath = (path: string, name: string): string => {
  const parent = splitPath(path).folder

  return parent ? `${parent}/${name}` : name
}

/** Длина имени без расширения: при переименовании выделено оно, как в WebStorm и Finder. */
export const stemLength = (name: string, isDirectory: boolean): number => {
  const dot = name.lastIndexOf('.')

  return isDirectory || dot <= 0 ? name.length : dot
}

/** Подпись пункта меню: корзина на Windows зовётся по-своему, Finder - общей подписью IDE. */
export const commandLabel = (command: TreeCommand): TreeMenuLabel => {
  if (command === 'trash') return IS_MAC ? 'fileTree.menu.delete' : 'fileTree.menu.deleteWindows'
  if (command === 'reveal') return REVEAL_LABEL

  return `fileTree.menu.${command}`
}

/**
 * Клавиша дерева - как в WebStorm и Finder: ⌘X, ⌘C, ⌘V, ⌥⌘C - путь, ⇧F6 и F2 - имя, ⌘⌫ и
 * Delete - в корзину; ⌥⌘R - показать в Finder, как в VS Code. Остальное - не дерева.
 */
export const treeShortcut = (
  event: Pick<KeyboardEvent, 'key' | 'code' | 'metaKey' | 'altKey' | 'shiftKey' | 'ctrlKey'>,
): TreeCommand | null => {
  const { key, code, metaKey, altKey, shiftKey, ctrlKey } = event

  if (ctrlKey) return null
  if (key === 'F2' || (key === 'F6' && shiftKey)) return 'rename'
  if (key === 'Delete' || (key === 'Backspace' && metaKey)) return 'trash'
  // ⌥⌘C и ⌥⌘R на маке, Alt+C и Alt+R на Windows (isAltCommand).
  if (code === 'KeyC' && !shiftKey && isAltCommand(event)) return 'copyPath'
  if (code === 'KeyR' && !shiftKey && isAltCommand(event)) return 'reveal'
  if (!metaKey || shiftKey || altKey) return null
  if (code === 'KeyC') return 'copy'
  if (code === 'KeyX') return 'cut'
  if (code === 'KeyV') return 'paste'

  return null
}
