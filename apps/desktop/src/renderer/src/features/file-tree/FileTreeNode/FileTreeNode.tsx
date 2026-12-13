import { useRef, useEffect } from 'react'
import type { DragEvent, MouseEvent } from 'react'
import clsx from 'clsx'
import { ChevronRight } from 'lucide-react'

import { letterCase } from '@agentic-workstation/ui/Badge.utils'
import { FileIcon } from '@agentic-workstation/ui/FileIcon'

import { ROW_PATH, TREE_ROWS, ROW_DIRECTORY } from '../file-tree.constants'
import {
  useIsCut,
  useIsExpanded,
  useIsDropTarget,
  useRevealSerial,
  useFileTreeStore,
} from '../file-tree.store'
import { rowsOf, rangeOf, pathOfRow, draggedPaths } from '../file-tree.utils'
import { useTreeStatus } from '../git-status.queries'
import {
  useIsLead,
  useHasLead,
  selectionOf,
  useIsPicked,
  useWantsFocus,
  useTreeSelectionStore,
} from '../tree-selection.store'
import { withMacKeys } from '../../../lib/keys'
import { writeProjectPaths } from '../../../lib/project-drag'
import { useSelectionStore } from '../../../state/selection.store'
import { TREE_ICON_SIZE, TREE_ICON_STROKE_WIDTH } from './FileTreeNode.constants'
import styles from './FileTreeNode.module.scss'
import type { FileTreeNodeProps } from './FileTreeNode.types'
import { depthStyle } from './FileTreeNode.utils'
import { DirectoryChildren } from './parts/DirectoryChildren'

/**
 * Строка дерева: щелчок выделяет её и раскрывает папку или открывает файл, ⌘-щелчок (Ctrl на
 * Windows) добавляет в набор, ⇧-щелчок - диапазон, как в Finder (ADR 0189). Иконка - по типу
 * файла, цвет имени - по статусу git, как в WebStorm. Вложенное рисует DirectoryChildren - тот же
 * узел на уровень глубже. Меню правой кнопки и клавиши ловит дерево целиком - по атрибутам
 * строки. Tab входит в дерево на ведущей строке (на первой, пока её нет); вырезанная - бледнее.
 */
export const FileTreeNode = ({
  projectId,
  entry,
  depth,
  flat = false,
  tabStop = false,
}: FileTreeNodeProps) => {
  const path = entry.relativePath
  const isDirectory = entry.kind === 'directory'
  const isExpanded = useIsExpanded(projectId, path)
  const isPicked = useIsPicked(projectId, path)
  const isLead = useIsLead(projectId, path)
  const hasLead = useHasLead(projectId)
  const wantsFocus = useWantsFocus(projectId, path)
  const toggleDirectory = useFileTreeStore((state) => state.toggleDirectory)
  const selectFile = useSelectionStore((state) => state.selectFile)
  const revealSerial = useRevealSerial(projectId, path)
  const status = useTreeStatus(projectId, path, isDirectory)
  const isCut = useIsCut(projectId, path)
  const isDropTarget = useIsDropTarget(projectId, path)
  const ref = useRef<HTMLButtonElement>(null)

  // Строка стала ведущей (стрелкой, открытым в редакторе файлом) или её попросили показать
  // (поиск, ссылка в ленте), а она за краем панели - прокрутить к ней.
  useEffect(() => {
    if (isLead || revealSerial > 0) ref.current?.scrollIntoView({ block: 'nearest' })
  }, [isLead, revealSerial])

  // Фокус после действия: вставленное и перенесённое встаёт строкой позже ответа - ждём её.
  useEffect(() => {
    if (!wantsFocus) return

    ref.current?.focus()
    useTreeSelectionStore.getState().focusTaken()
  }, [wantsFocus])

  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    const picked = useTreeSelectionStore.getState()

    if (withMacKeys(event).metaKey) return picked.toggle(projectId, path)
    if (event.shiftKey) {
      const paths = rowsOf(event.currentTarget.closest(`[${TREE_ROWS}]`)).map(pathOfRow)

      return picked.select(projectId, rangeOf(paths, selectionOf(projectId).anchor, path), {
        lead: path,
        keepAnchor: true,
      })
    }

    picked.select(projectId, [path])

    if (!isDirectory) return selectFile(projectId, path)

    toggleDirectory(projectId, path)

    if (isExpanded) picked.collapsed(projectId, path)
  }

  // Строки можно бросить в поле Claude Code: файлы и папки встанут туда чипами. Тащат
  // выделенную - едет весь набор.
  const handleDragStart = (event: DragEvent<HTMLButtonElement>) =>
    writeProjectPaths(
      event.dataTransfer,
      draggedPaths(
        event.currentTarget.closest(`[${TREE_ROWS}]`),
        isPicked ? selectionOf(projectId).paths : [path],
      ),
    )

  return (
    <>
      <button
        ref={ref}
        type="button"
        tabIndex={isLead || (tabStop && !hasLead) ? 0 : -1}
        aria-expanded={isDirectory ? isExpanded : undefined}
        aria-selected={isPicked}
        className={clsx(
          styles.row,
          isPicked && styles.selected,
          isCut && styles.cut,
          isDropTarget && styles.dropTarget,
        )}
        {...{ [ROW_PATH]: path, [ROW_DIRECTORY]: isDirectory ? '' : undefined }}
        // eslint-disable-next-line no-restricted-syntax -- отступ зависит от глубины
        style={depthStyle(depth)}
        draggable
        onDragStart={handleDragStart}
        onClick={handleClick}>
        <ChevronRight
          size={TREE_ICON_SIZE}
          strokeWidth={TREE_ICON_STROKE_WIDTH}
          className={clsx(
            styles.chevron,
            isExpanded && styles.expanded,
            !isDirectory && (flat ? styles.absent : styles.hidden),
          )}
          aria-hidden
        />
        <FileIcon path={path} kind={isDirectory ? 'folder' : 'file'} expanded={isExpanded} />
        <span
          className={clsx(styles.name, status && styles[status])}
          data-case={letterCase(entry.name)}>
          {entry.name}
        </span>
      </button>
      {isDirectory && isExpanded && (
        <DirectoryChildren projectId={projectId} relativePath={path} depth={depth + 1} />
      )}
    </>
  )
}
