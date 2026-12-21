import type { FileOpsEffect } from '@shared/file-ops'

import { editorDocuments } from '../../state/editor-documents'
import { NO_TABS, tabsUnder, tabTarget } from '../../state/editor-tabs.utils'
import { useSelectionStore } from '../../state/selection.store'
import { TREE_ROWS } from './file-tree.constants'
import { useFileTreeStore } from './file-tree.store'
import type { TreePlace, TreeSelection } from './file-tree.types'
import { rowsOf, addressOf, survivorOf } from './file-tree.utils'
import {
  pathOfRow,
  rootRowOf,
  favoriteRow,
  isRowInside,
  isFavoriteRow,
  favoriteRowsOf,
  favoritesTreeId,
} from './tree-rows.utils'
import { selectionOf, useTreeSelectionStore } from './tree-selection.store'

type EffectOptions = { expand?: boolean; marks?: readonly string[] }

const NOTHING: TreeSelection = { paths: [], lead: null, anchor: null }

/**
 * Адреса строк дерева сверху вниз. Дерево - по id: спрятанный вид остаётся в странице, и деревьев в
 * ней бывает два - файлов и избранного.
 */
const rowsIn = (treeId: string): string[] =>
  rowsOf(document.querySelector(`[${TREE_ROWS}="${treeId}"]`)).map(addressOf)

/**
 * Открытый в редакторе файл - выделенной строкой избранного. Он уже ведущий (по его строке и нажали)
 * - остаётся она, хотя бы файл был отмечен и сам, и внутри отмеченной папки. Файл мимо избранного -
 * прежний больше не выделен.
 */
export const selectOpened = (projectId: string, opened: string | undefined): void => {
  const treeId = favoritesTreeId(projectId)
  const picked = useTreeSelectionStore.getState()
  const { lead } = selectionOf(treeId)

  if (lead !== null && pathOfRow(lead) === opened) return

  const roots = rowsIn(treeId).filter(isFavoriteRow)
  const [row] = opened === undefined ? [] : favoriteRowsOf([opened], roots, NOTHING)

  if (row === undefined) picked.clear(treeId)
  else picked.select(treeId, [row])
}

/** Строки уходят из дерева - фокус и выделение на соседней (survivorOf); соседей нет - ничего. */
const focusBeside = (treeId: string, gone: (row: string) => boolean, lead: string | null): void => {
  const survivor = survivorOf(rowsIn(treeId), gone, lead)

  if (survivor !== null) {
    useTreeSelectionStore.getState().select(treeId, [survivor], { focus: true })
  }
}

/**
 * Отметки снимают в самом избранном: уходят их строки, а тот же файл внутри другой отмеченной
 * папки остаётся на месте. Сняли с него - остаётся и фокус.
 */
export const focusBesideMarks = (treeId: string, paths: readonly string[]): void => {
  const marks = paths.map(favoriteRow)
  const gone = (row: string) => marks.includes(rootRowOf(row))
  const { lead } = selectionOf(treeId)

  if (lead !== null && gone(lead)) focusBeside(treeId, gone, lead)
}

/**
 * Показать пути строками дерева и отдать им фокус. В избранном видно только отмеченное и то, что
 * внутри: появилось мимо него - фокус остаётся где был. Отметки (marks) - из списка, а не со
 * страницы: файл вернули из корзины, а строка его отметки ещё не встала.
 */
const showRows = (
  { id, treeId }: TreePlace,
  paths: readonly string[],
  { expand = false, marks = [] }: EffectOptions,
): void => {
  const picked = useTreeSelectionStore.getState()
  const found =
    treeId === id ? paths : favoriteRowsOf(paths, marks.map(favoriteRow), selectionOf(treeId))

  for (const row of found) useFileTreeStore.getState().revealPath(treeId, row, { expand })

  if (found.length > 0) picked.select(treeId, found, { focus: true })
  else picked.refocus(treeId)
}

/**
 * Окно следом за действием над файлами (и его отменой): вкладки, раскрытые папки, вырезанное и
 * выделение обоих деревьев (файлов и избранного) - на новых местах, вкладки убранного закрыты,
 * появившееся показано и выделено в том дереве, где действовали (place), фокус - на нём, как в
 * Finder после вставки; убрали - фокус на соседней строке. expand - раскрыть и само появившееся:
 * создали папку; marks - всё отмеченное избранным. Вкладки убранного закрываются без вопроса о несохранённом: файла больше нет, а
 * дописать его значило бы вернуть его из корзины.
 */
export const applyEffect = (
  place: TreePlace,
  effect: FileOpsEffect,
  options: EffectOptions = {},
): void => {
  const tabs = useSelectionStore.getState()
  const tree = useFileTreeStore.getState()
  const picked = useTreeSelectionStore.getState()
  const projectId = place.id
  const treeIds = [projectId, favoritesTreeId(projectId)]
  // До уборки: убранная строка из выделения уйдёт, а соседа ищут от неё.
  const { lead } = selectionOf(place.treeId)

  for (const { from, to } of effect.moved) {
    tabs.moveTabs(projectId, from, to)

    for (const treeId of treeIds) {
      tree.moved(treeId, from, to)
      picked.moved(treeId, from, to)
    }
  }

  for (const path of effect.removed) {
    const keys = tabsUnder(useSelectionStore.getState().tabsByProject[projectId] ?? NO_TABS, path)

    editorDocuments()?.discard(
      projectId,
      keys.map((key) => tabTarget(key).path),
    )
    tabs.closeTabs(projectId, keys)

    for (const treeId of treeIds) {
      tree.removed(treeId, path)
      picked.removed(treeId, path)
    }
  }

  const shown = [...effect.moved.map(({ to }) => to), ...effect.added]

  if (shown.length > 0) return showRows(place, shown, options)

  focusBeside(place.treeId, (row) => isRowInside(row, effect.removed), lead)
}
