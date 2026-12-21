import { useRef, useState, useEffect } from 'react'
import clsx from 'clsx'

import { useTreeInput, useTreeCommands } from '../FileTreeView.hooks'
import styles from '../FileTreeView.module.scss'
import type { TreePaneProps } from '../FileTreeView.types'
import { TREE_ROWS } from '../../file-tree.constants'
import { useIsDropTarget } from '../../file-tree.store'
import { useTreeDrop } from '../../tree-drop.hooks'
import { ROOT_FOCUS, useWantsFocus, useTreeSelectionStore } from '../../tree-selection.store'
import { CreateDialog } from './CreateDialog'
import { MoveDialog } from './MoveDialog'
import { RenameDialog } from './RenameDialog'
import { TrashDialog } from './TrashDialog'
import { TreeMenu } from './TreeMenu'

/**
 * Дерево под своей шапкой: строки, меню правой кнопки, выделение, клавиши, перетаскивание и окна
 * действий (ADR 0189) - одни на дерево файлов и на избранное (ADR 0266). Строка, над которой
 * действие, - по атрибутам кнопки строки (меню и клавиши ловятся здесь, одним обработчиком, а не в
 * каждой строке); пустое место под строками дерева файлов - корень проекта, его меню встаёт у точки
 * нажатия, а у избранного корня нет.
 */
export const TreePane = ({ place, header, children }: TreePaneProps) => {
  const { id: projectId, treeId } = place
  const hasRoot = treeId === projectId
  const commands = useTreeCommands(place)
  const { menu, setMenu, dialog, closeDialog, isAllowed, run, moveDropped } = commands
  const drop = useTreeDrop(place, moveDropped)
  const isDropRoot = useIsDropTarget(projectId, '')
  const wantsFocus = useWantsFocus(treeId, ROOT_FOCUS)
  const treeRef = useRef<HTMLDivElement>(null)
  // Якорь меню корня - точка нажатия на пустом месте. Стоит всегда: иначе панель открылась бы
  // на рендер позже меню, и меню не поставило бы фокус на первый пункт.
  const [anchor, setAnchor] = useState<HTMLSpanElement | null>(null)
  const [point, setPoint] = useState<{ left: number; top: number } | null>(null)
  const { handleKeyDown, handleMouseDown, handleContextMenu } = useTreeInput(
    treeId,
    hasRoot,
    commands,
    anchor,
    setPoint,
  )

  // Окно закрылось, а ведущей строки нет - клавиши самому дереву (вставка - в корень).
  useEffect(() => {
    if (!wantsFocus) return

    treeRef.current?.focus()
    useTreeSelectionStore.getState().focusTaken()
  }, [wantsFocus])

  const handleMenuClosed = () => setMenu(null)

  return (
    <div className={styles.view}>
      {header}
      <div
        ref={treeRef}
        className={clsx(styles.tree, isDropRoot && styles.dropRoot)}
        tabIndex={-1}
        {...{ [TREE_ROWS]: treeId }}
        onMouseDown={handleMouseDown}
        onContextMenu={handleContextMenu}
        onKeyDown={handleKeyDown}
        onDragEnter={drop.handleDragEnter}
        onDragLeave={drop.handleDragLeave}
        onDragOver={drop.handleDragOver}
        onDrop={drop.handleDrop}>
        {children}
        <span
          ref={setAnchor}
          className={styles.anchor}
          // eslint-disable-next-line no-restricted-syntax -- точка нажатия известна только в рантайме
          style={point ?? undefined}
        />
      </div>
      <TreeMenu
        projectId={projectId}
        menu={menu}
        isAllowed={isAllowed}
        onCommand={run}
        onClose={handleMenuClosed}
      />
      {dialog?.kind === 'create' && (
        <CreateDialog
          place={place}
          parent={dialog.parent}
          entry={dialog.entry}
          onClose={closeDialog}
        />
      )}
      {dialog?.kind === 'rename' && (
        <RenameDialog place={place} item={dialog.item} onClose={closeDialog} />
      )}
      {dialog?.kind === 'move' && (
        <MoveDialog place={place} moves={dialog.moves} label={dialog.label} onClose={closeDialog} />
      )}
      {dialog?.kind === 'trash' && (
        <TrashDialog
          place={place}
          paths={dialog.paths}
          isDirectory={dialog.isDirectory}
          onClose={closeDialog}
        />
      )}
    </div>
  )
}
