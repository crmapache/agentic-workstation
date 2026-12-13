import { useRef, useState, useEffect } from 'react'
import clsx from 'clsx'

import { useTreeInput, useTreeCommands } from '../FileTreeView.hooks'
import styles from '../FileTreeView.module.scss'
import type { ProjectTreeProps } from '../FileTreeView.types'
import { TREE_ROWS } from '../../file-tree.constants'
import { useIsDropTarget } from '../../file-tree.store'
import { useTreeDrop } from '../../tree-drop.hooks'
import { ROOT_FOCUS, useWantsFocus, useTreeSelectionStore } from '../../tree-selection.store'
import { DirectoryChildren } from '../../FileTreeNode/parts/DirectoryChildren'
import { isOutsidePath } from '../../../../lib/path.utils'
import { useSelectedPath } from '../../../../state/selection.store'
import { CreateDialog } from './CreateDialog'
import { MoveDialog } from './MoveDialog'
import { RenameDialog } from './RenameDialog'
import { TrashDialog } from './TrashDialog'
import { TreeHeader } from './TreeHeader'
import { TreeMenu } from './TreeMenu'

/**
 * Дерево проекта с шапкой, меню правой кнопки, выделением и клавишами (ADR 0189). Строка, над
 * которой действие, - по атрибутам кнопки строки (меню и клавиши ловятся здесь, одним
 * обработчиком, а не в каждой строке); пустое место под строками - корень проекта, его меню
 * встаёт у точки нажатия. Файл, открытый в редакторе, - выделенная строка, как раньше.
 */
export const ProjectTree = ({ project }: ProjectTreeProps) => {
  const commands = useTreeCommands(project)
  const { menu, setMenu, dialog, closeDialog, run, moveDropped } = commands
  const drop = useTreeDrop(project, moveDropped)
  const isDropRoot = useIsDropTarget(project.id, '')
  const opened = useSelectedPath(project.id)
  const wantsFocus = useWantsFocus(project.id, ROOT_FOCUS)
  const treeRef = useRef<HTMLDivElement>(null)
  // Якорь меню корня - точка нажатия на пустом месте. Стоит всегда: иначе панель открылась бы
  // на рендер позже меню, и меню не поставило бы фокус на первый пункт.
  const [anchor, setAnchor] = useState<HTMLSpanElement | null>(null)
  const [point, setPoint] = useState<{ left: number; top: number } | null>(null)
  const { handleKeyDown, handleMouseDown, handleContextMenu } = useTreeInput(
    project,
    commands,
    anchor,
    setPoint,
  )

  // Открыли файл (вкладкой, поиском, ссылкой) - выделена его строка, как в WebStorm.
  useEffect(() => {
    if (opened !== undefined && !isOutsidePath(opened)) {
      useTreeSelectionStore.getState().select(project.id, [opened])
    }
  }, [opened, project.id])

  // Окно закрылось, а ведущей строки нет - клавиши самому дереву (вставка - в корень).
  useEffect(() => {
    if (!wantsFocus) return

    treeRef.current?.focus()
    useTreeSelectionStore.getState().focusTaken()
  }, [wantsFocus])

  const handleMenuClosed = () => setMenu(null)

  return (
    <div className={styles.view}>
      <TreeHeader projectId={project.id} />
      <div
        ref={treeRef}
        className={clsx(styles.tree, isDropRoot && styles.dropRoot)}
        tabIndex={-1}
        {...{ [TREE_ROWS]: '' }}
        onMouseDown={handleMouseDown}
        onContextMenu={handleContextMenu}
        onKeyDown={handleKeyDown}
        onDragEnter={drop.handleDragEnter}
        onDragLeave={drop.handleDragLeave}
        onDragOver={drop.handleDragOver}
        onDrop={drop.handleDrop}>
        <DirectoryChildren projectId={project.id} relativePath="" depth={0} />
        <span
          ref={setAnchor}
          className={styles.anchor}
          // eslint-disable-next-line no-restricted-syntax -- точка нажатия известна только в рантайме
          style={point ?? undefined}
        />
      </div>
      <TreeMenu projectId={project.id} menu={menu} onCommand={run} onClose={handleMenuClosed} />
      {dialog?.kind === 'create' && (
        <CreateDialog
          project={project}
          parent={dialog.parent}
          entry={dialog.entry}
          onClose={closeDialog}
        />
      )}
      {dialog?.kind === 'rename' && (
        <RenameDialog project={project} item={dialog.item} onClose={closeDialog} />
      )}
      {dialog?.kind === 'move' && (
        <MoveDialog
          project={project}
          moves={dialog.moves}
          label={dialog.label}
          onClose={closeDialog}
        />
      )}
      {dialog?.kind === 'trash' && (
        <TrashDialog
          project={project}
          paths={dialog.paths}
          isDirectory={dialog.isDirectory}
          onClose={closeDialog}
        />
      )}
    </div>
  )
}
