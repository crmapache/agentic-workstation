import type { DirectoryEntry } from '@shared/fs'

import { isInsideAny, movedPathOf } from '../../lib/path.utils'
import { PROJECT_PATHS_MIME } from '../../lib/project-drag'
import { ROW_PATH, ROW_DIRECTORY } from './file-tree.constants'

/** Папки, которые надо раскрыть, чтобы увидеть путь: «a/b/c.ts» - «a» и «a/b». */
export const ancestorPaths = (relativePath: string): string[] => {
  const parts = relativePath.split('/').slice(0, -1)

  return parts.map((_, index) => parts.slice(0, index + 1).join('/'))
}

/**
 * Папки-ссылки среди прочитанных списков. Дерево показывает внутри них цель ссылки, а
 * macOS сообщает об изменениях по настоящему пути цели - сами они о себе не узнают.
 */
export const symlinkedFolders = (listings: readonly (DirectoryEntry[] | undefined)[]): string[] =>
  listings.flatMap(
    (entries) =>
      entries
        ?.filter(({ kind, isSymlink }) => isSymlink && kind === 'directory')
        .map(({ relativePath }) => relativePath) ?? [],
  )

/**
 * Раскрытые папки после переноса: сама перенесённая и всё внутри неё - под новым путём, папка,
 * куда перенесли, раскрыта: видно, куда легло.
 */
export const movedExpanded = (expanded: readonly string[], from: string, to: string): string[] => {
  const moved = expanded.map((path) => movedPathOf(path, from, to))

  return [...new Set([...moved, ...ancestorPaths(to)])]
}

/** Раскрытые папки без убранной в корзину и всего внутри неё. */
export const withoutExpanded = (expanded: readonly string[], gone: string): string[] =>
  expanded.filter((path) => !isInsideAny(path, [gone]))

/** Строки дерева сверху вниз - как они стоят на странице (раскрытые папки - со своим). */
export const rowsOf = (container: Element | null): HTMLElement[] =>
  container ? [...container.querySelectorAll<HTMLElement>(`[${ROW_PATH}]`)] : []

/** Путь строки от корня проекта. */
export const pathOfRow = (row: Element): string => row.getAttribute(ROW_PATH) ?? ''

/** Пути строк от опоры до строки включительно, в порядке страницы (⇧-щелчок, ⇧-стрелки). */
export const rangeOf = (
  paths: readonly string[],
  anchor: string | null,
  path: string,
): string[] => {
  const to = paths.indexOf(path)
  const from = anchor === null ? -1 : paths.indexOf(anchor)

  if (to < 0) return []
  if (from < 0) return [path]

  return paths.slice(Math.min(from, to), Math.max(from, to) + 1)
}

/**
 * Пути для перетаскивания в поле Claude Code: папка - с «/» на конце, как её ждёт чип. Папка или
 * файл - по строке на странице; строки нет - путь как есть.
 */
export const draggedPaths = (container: Element | null, paths: readonly string[]): string[] => {
  const folders = new Set(
    rowsOf(container)
      .filter((row) => row.hasAttribute(ROW_DIRECTORY))
      .map(pathOfRow),
  )

  return paths.map((path) => (folders.has(path) ? `${path}/` : path))
}

/**
 * Строка, которая остаётся рядом с убранными: следующая за первой убранной, иначе предыдущая.
 * Фокус переходит на неё, как в VS Code, - иначе он ушёл бы со страницы вместе со строкой, и
 * следующая клавиша (⇧⌘Z) до дерева не дошла бы. null - рядом ничего не осталось.
 */
export const survivorOf = (paths: readonly string[], removed: readonly string[]): string | null => {
  const gone = (path: string) => isInsideAny(path, removed)
  const first = paths.findIndex(gone)

  if (first < 0) return null

  return (
    paths.slice(first).find((path) => !gone(path)) ??
    paths
      .slice(0, first)
      .reverse()
      .find((path) => !gone(path)) ??
    null
  )
}

/** Набор без вложенного: папка уйдёт со всем, что внутри, и её файл отдельно не трогается. */
export const topmost = (paths: readonly string[]): string[] =>
  paths.filter(
    (path) => path !== '' && !paths.some((other) => other !== path && isInsideAny(path, [other])),
  )

/** Что несут над деревом: строки проекта (дерево, список изменений), файлы с диска или чужое. */
export const dropKindOf = (types: readonly string[]): 'tree' | 'files' | null =>
  types.includes(PROJECT_PATHS_MIME) ? 'tree' : types.includes('Files') ? 'files' : null

/** Брошенные строки проекта: у папок без «/» на конце (так их ждёт чип поля) и без вложенного. */
export const droppedTreePaths = (paths: readonly string[]): string[] =>
  topmost(paths.map((path) => path.replace(/\/+$/, '')))
