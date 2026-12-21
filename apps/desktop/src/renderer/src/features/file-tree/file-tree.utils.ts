import type { DirectoryEntry } from '@shared/fs'

import { isInsideAny } from '../../lib/path.utils'
import { PROJECT_PATHS_MIME } from '../../lib/project-drag'
import { ROW_ADDRESS, ROW_DIRECTORY } from './file-tree.constants'
import { movedRow, pathOfRow, isRowInside } from './tree-rows.utils'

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

/** Раскрытые папки после переноса: сама перенесённая и всё внутри неё - под новым адресом. */
export const movedExpanded = (expanded: readonly string[], from: string, to: string): string[] => [
  ...new Set(expanded.map((row) => movedRow(row, from, to)).filter((row) => row !== null)),
]

/** Раскрытые папки без убранной в корзину и всего внутри неё. */
export const withoutExpanded = (expanded: readonly string[], gone: string): string[] =>
  expanded.filter((row) => !isRowInside(row, [gone]))

/** Строки дерева сверху вниз - как они стоят на странице (раскрытые папки - со своим). */
export const rowsOf = (container: Element | null): HTMLElement[] =>
  container ? [...container.querySelectorAll<HTMLElement>(`[${ROW_ADDRESS}]`)] : []

/** Адрес строки на странице. */
export const addressOf = (row: Element): string => row.getAttribute(ROW_ADDRESS) ?? ''

/** Адреса строк от опоры до строки включительно, в порядке страницы (⇧-щелчок, ⇧-стрелки). */
export const rangeOf = (rows: readonly string[], anchor: string | null, row: string): string[] => {
  const to = rows.indexOf(row)
  const from = anchor === null ? -1 : rows.indexOf(anchor)

  if (to < 0) return []
  if (from < 0) return [row]

  return rows.slice(Math.min(from, to), Math.max(from, to) + 1)
}

/**
 * Пути для перетаскивания в поле Claude Code: папка - с «/» на конце, как её ждёт чип. Папка или
 * файл - по строке на странице; строки нет - путь как есть.
 */
export const draggedPaths = (container: Element | null, rows: readonly string[]): string[] => {
  const folders = new Set(
    rowsOf(container)
      .filter((row) => row.hasAttribute(ROW_DIRECTORY))
      .map(addressOf),
  )

  return [...new Set(rows.map((row) => (folders.has(row) ? `${pathOfRow(row)}/` : pathOfRow(row))))]
}

/**
 * Строка, которая остаётся рядом с убранными: следующая за убранной, иначе предыдущая. Фокус
 * переходит на неё, как в VS Code, - иначе он ушёл бы со страницы вместе со строкой, и следующая
 * клавиша (⇧⌘Z) до дерева не дошла бы. rows - адреса строк на странице, gone - какие уходят, lead -
 * над которой действовали: в избранном файл уходит и из отмеченной папки выше, а сосед нужен
 * здесь. Её нет среди убранных - счёт от первой из них. null - рядом ничего не осталось.
 */
export const survivorOf = (
  rows: readonly string[],
  gone: (row: string) => boolean,
  lead: string | null = null,
): string | null => {
  const first = lead !== null && gone(lead) ? rows.indexOf(lead) : rows.findIndex(gone)

  if (first < 0) return null

  return (
    rows.slice(first).find((row) => !gone(row)) ??
    rows
      .slice(0, first)
      .reverse()
      .find((row) => !gone(row)) ??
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
