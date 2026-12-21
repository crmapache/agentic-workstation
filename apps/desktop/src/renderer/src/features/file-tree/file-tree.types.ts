import type { Project } from '@shared/workspace'

/**
 * Дерево, в котором действуют: проект и чьё раскрытое и выделение - его дерева файлов (treeId - id
 * проекта) или избранного (favoritesTreeId).
 */
export type TreePlace = Pick<Project, 'id' | 'rootPath'> & { treeId: string }

/**
 * Строка дерева или корень проекта (пустое место под строками): путь от корня, '' - корень; row -
 * адрес строки, в избранном он не равен пути (tree-rows.utils.ts).
 */
export type TreeItem = { row: string; path: string; isDirectory: boolean }

/**
 * Над чем действие дерева: at - строка под фокусом или под правой кнопкой (куда вставить и
 * создать, что переименовать), paths - выделенный набор без вложенного друг в друга (что
 * копировать, вырезать, дублировать, убрать), picked - он же со вложенным: избранному важна каждая
 * строка. У корня наборы пусты.
 */
export type TreeTarget = { at: TreeItem; paths: string[]; picked: string[] }

/**
 * Выделение в дереве, как в Finder: набор строк (их адреса), ведущая (под фокусом клавиатуры,
 * Tab входит в дерево на ней) и опора диапазона ⇧-клика и ⇧-стрелок.
 */
export type TreeSelection = { paths: string[]; lead: string | null; anchor: string | null }

/** Откуда перенос: вставленное вырезанное после него уходит из буфера, переименование и перенос - нет. */
export type MoveLabel = 'paste' | 'move' | 'rename'
