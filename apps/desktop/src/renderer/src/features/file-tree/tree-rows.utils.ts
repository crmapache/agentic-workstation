import { isInsideAny, movedPathOf } from '../../lib/path.utils'
import type { TreeSelection } from './file-tree.types'

/**
 * Адрес строки - чем дерево различает строки: раскрытое, выделение, фокус. В дереве проекта адрес -
 * сам путь от корня. В избранном (ADR 0266) один путь бывает на двух строках разом - отмеченный
 * файл и он же внутри отмеченной папки, - поэтому адрес там начинается с отметки: её путь, где
 * вместо «/» стоит этот знак, дальше - путь внутри неё. Так отметка остаётся одной частью адреса, и
 * правила дерева (родитель, вложенное, диапазон) работают с адресом как с обычным путём. В имени
 * файла нулевого знака не бывает ни на маке, ни на Windows.
 */
const MARK = '\0'

/** Дерево избранного проекта - своё раскрытое и выделенное, отдельно от дерева файлов. */
export const favoritesTreeId = (projectId: string): string => `${projectId}:favorites`

/** Адрес строки отмеченного файла или папки. */
export const favoriteRow = (path: string): string => MARK + path.replaceAll('/', MARK)

/** Путь от корня проекта по адресу строки любого дерева. */
export const pathOfRow = (row: string): string =>
  row.startsWith(MARK) ? row.slice(1).replaceAll(MARK, '/') : row

/** Строка - сама отметка избранного, а не то, что раскрыто внутри отмеченной папки. */
export const isFavoriteRow = (row: string): boolean => row.startsWith(MARK) && !row.includes('/')

/** Адрес строки внутри папки; в корне проекта адрес - одно имя. */
export const childRow = (folder: string, name: string): string =>
  folder ? `${folder}/${name}` : name

/** Адрес отметки, внутри которой стоит строка избранного (у самой отметки - её адрес). */
export const rootRowOf = (row: string): string => row.split('/')[0] ?? row

/** Уйдёт ли строка вместе с путями: сама или внутри убранной папки, в любом из деревьев. */
export const isRowInside = (row: string, paths: readonly string[]): boolean =>
  isInsideAny(pathOfRow(row), paths)

/** Адрес пути внутри отметки root (или её самой); путь лежит не в ней - null. */
const rowInside = (root: string, path: string): string | null => {
  const folder = pathOfRow(root)

  return isInsideAny(path, [folder]) ? root + path.slice(folder.length) : null
}

/**
 * Адрес строки после переноса from → to. В избранном отметка едет за своим файлом сама, а
 * унесённое из отмеченной папки в ней больше не стоит - null.
 */
export const movedRow = (row: string, from: string, to: string): string | null => {
  const path = movedPathOf(pathOfRow(row), from, to)

  if (!row.startsWith(MARK)) return path

  return rowInside(favoriteRow(movedPathOf(pathOfRow(rootRowOf(row)), from, to)), path)
}

/**
 * Строки избранного для путей: рядом с выделенным (действие было там), иначе сама отметка, иначе
 * первая папка, внутри которой путь лежит. Пути вне избранного строк в нём не имеют. roots - адреса
 * отметок.
 */
export const favoriteRowsOf = (
  paths: readonly string[],
  roots: readonly string[],
  selection: TreeSelection,
): string[] => {
  const picked = selection.lead === null ? selection.paths : [selection.lead, ...selection.paths]
  const near = picked.map(rootRowOf)

  return paths.flatMap((path) => {
    const own = roots.filter((root) => root === favoriteRow(path))
    const row = [...near, ...own, ...roots]
      .map((root) => rowInside(root, path))
      .find((found) => found !== null)

    return row === undefined || row === null ? [] : [row]
  })
}
