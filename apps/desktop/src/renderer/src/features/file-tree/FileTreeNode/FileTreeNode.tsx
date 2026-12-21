import { useRef, useEffect } from 'react'
import type { DragEvent, MouseEvent } from 'react'
import clsx from 'clsx'
import { Star, ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { letterCase } from '@agentic-workstation/ui/Badge.utils'
import { FileIcon } from '@agentic-workstation/ui/FileIcon'

import { useIsFavorite } from '../favorites.queries'
import { TREE_ROWS, ROW_ADDRESS, ROW_DIRECTORY } from '../file-tree.constants'
import {
  useIsCut,
  useIsExpanded,
  useIsDropTarget,
  useRevealSerial,
  useFileTreeStore,
} from '../file-tree.store'
import { rowsOf, rangeOf, addressOf, draggedPaths } from '../file-tree.utils'
import { useTreeStatus } from '../git-status.queries'
import { isFavoriteRow } from '../tree-rows.utils'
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
import { TREE_ICON_SIZE, TREE_STAR_SIZE, TREE_ICON_STROKE_WIDTH } from './FileTreeNode.constants'
import styles from './FileTreeNode.module.scss'
import type { FileTreeNodeProps } from './FileTreeNode.types'
import { depthStyle } from './FileTreeNode.utils'
import { DirectoryChildren } from './parts/DirectoryChildren'

/**
 * Строка дерева: щелчок выделяет её и раскрывает папку или открывает файл, ⌘-щелчок (Ctrl на
 * Windows) добавляет в набор, ⇧-щелчок - диапазон, как в Finder (ADR 0189). Иконка - по типу
 * файла, цвет имени - по статусу git, как в WebStorm. Вложенное рисует DirectoryChildren - тот же
 * узел на уровень глубже. Меню правой кнопки и клавиши ловит дерево целиком - по атрибутам
 * строки. Tab входит в дерево на ведущей строке (на первой, пока её нет); вырезанная - бледнее,
 * отмеченная избранной - со звездой у края. Та же строка стоит и в избранном (ADR 0266).
 */
export const FileTreeNode = ({
  projectId,
  treeId,
  row,
  entry,
  depth,
  flat = false,
  tabStop = false,
  place = '',
}: FileTreeNodeProps) => {
  const { t } = useTranslation()
  const path = entry.relativePath
  const isDirectory = entry.kind === 'directory'
  const isExpanded = useIsExpanded(treeId, row)
  const isPicked = useIsPicked(treeId, row)
  const isLead = useIsLead(treeId, row)
  const hasLead = useHasLead(treeId)
  const wantsFocus = useWantsFocus(treeId, row)
  const toggleDirectory = useFileTreeStore((state) => state.toggleDirectory)
  const selectFile = useSelectionStore((state) => state.selectFile)
  const revealSerial = useRevealSerial(treeId, row)
  const status = useTreeStatus(projectId, path, isDirectory)
  const isCut = useIsCut(projectId, path)
  // Верхние строки избранного отмечены все: звезда у каждой ничего бы не сказала.
  const isStarred = useIsFavorite(projectId, path) && !isFavoriteRow(row)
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

    if (withMacKeys(event).metaKey) return picked.toggle(treeId, row)
    if (event.shiftKey) {
      const rows = rowsOf(event.currentTarget.closest(`[${TREE_ROWS}]`)).map(addressOf)

      return picked.select(treeId, rangeOf(rows, selectionOf(treeId).anchor, row), {
        lead: row,
        keepAnchor: true,
      })
    }

    picked.select(treeId, [row])

    if (!isDirectory) return selectFile(projectId, path)

    toggleDirectory(treeId, row)

    if (isExpanded) picked.collapsed(treeId, row)
  }

  // Строки можно бросить в поле Claude Code: файлы и папки встанут туда чипами. Тащат
  // выделенную - едет весь набор.
  const handleDragStart = (event: DragEvent<HTMLButtonElement>) =>
    writeProjectPaths(
      event.dataTransfer,
      draggedPaths(
        event.currentTarget.closest(`[${TREE_ROWS}]`),
        isPicked ? selectionOf(treeId).paths : [row],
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
        {...{ [ROW_ADDRESS]: row, [ROW_DIRECTORY]: isDirectory ? '' : undefined }}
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
        {place && (
          <span className={styles.place}>
            <span className={styles.placeText}>{place}</span>
          </span>
        )}
        {isStarred && (
          <Star
            size={TREE_STAR_SIZE}
            strokeWidth={TREE_ICON_STROKE_WIDTH}
            className={styles.star}
            aria-label={t('fileTree.favorite')}
          />
        )}
      </button>
      {isDirectory && isExpanded && (
        <DirectoryChildren
          projectId={projectId}
          treeId={treeId}
          relativePath={path}
          row={row}
          depth={depth + 1}
        />
      )}
    </>
  )
}
