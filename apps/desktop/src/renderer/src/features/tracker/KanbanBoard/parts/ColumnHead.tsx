import { Pencil, Trash2, ArrowLeft, ArrowRight, CircleCheck, FoldHorizontal } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { letterCase } from '@agentic-workstation/ui/Badge.utils'
import { IconButton } from '@agentic-workstation/ui/IconButton'
import { Tooltip } from '@agentic-workstation/ui/Tooltip'

import styles from '../KanbanBoard.module.scss'
import type { ColumnHeadProps } from '../KanbanBoard.types'
import { useGroupActions } from '../../group-actions.hooks'
import { useTrackerActions } from '../../tracker.actions'
import { useTrackerStore } from '../../tracker.store'
import { ActionsMenu } from '../../ActionsMenu/ActionsMenu'
import type { ActionItem } from '../../ActionsMenu/ActionsMenu.types'
import { useBoard } from '../../Board/Board.context'

/**
 * Шапка колонки: галочка у колонки сделанного, название и подзаголовок (нажатие открывает её окно),
 * сколько карточек, свернуть в полоску и меню. За шапку колонку тянут - на другое место или в поле
 * чата ссылкой на все её карточки (ADR 0230).
 */
export const ColumnHead = ({ column, onFold }: ColumnHeadProps) => {
  const { t } = useTranslation()
  const { press, moveBy } = useBoard()
  const { apply } = useTrackerActions()
  const edit = useTrackerStore((state) => state.edit)
  const source = { kind: 'group' as const, id: column.id }
  const groupActions = useGroupActions(column)
  const items: ActionItem[] = [
    {
      key: 'edit',
      icon: Pencil,
      label: t('tracker.group.edit'),
      onSelect: () => edit({ kind: 'group', id: column.id }),
    },
    ...groupActions,
    {
      key: 'left',
      icon: ArrowLeft,
      label: t('tracker.group.moveLeft'),
      onSelect: () => moveBy(source, -1),
    },
    {
      key: 'right',
      icon: ArrowRight,
      label: t('tracker.group.moveRight'),
      onSelect: () => moveBy(source, 1),
    },
    {
      key: 'delete',
      icon: Trash2,
      label: t('tracker.group.delete'),
      danger: true,
      onSelect: () => void apply({ kind: 'group.delete', id: column.id }),
    },
  ]

  return (
    <header className={styles.head} onMouseDown={(event) => press(event, source)}>
      {column.done && (
        <Tooltip label={t('tracker.group.doneColumn')} placement="top">
          <span className={styles.doneMark} role="img" aria-label={t('tracker.group.doneColumn')}>
            <CircleCheck className={styles.doneIcon} aria-hidden />
          </span>
        </Tooltip>
      )}
      <button
        type="button"
        className={styles.heading}
        onClick={() => edit({ kind: 'group', id: column.id })}>
        <span
          className={styles.title}
          data-case={letterCase(column.title)}
          data-align-ignore={
            column.subtitle
              ? 'Заголовок - первая из двух строк шапки, не одна подпись в её середине'
              : undefined
          }>
          {column.title}
        </span>
        <span
          className={styles.count}
          data-align-ignore="Счётчик мельче и стоит на базовой линии заголовка (ADR 0223)">
          {column.tasks.length}
        </span>
        {column.subtitle && <span className={styles.subtitle}>{column.subtitle}</span>}
      </button>
      <span className={styles.tools}>
        <IconButton
          icon={FoldHorizontal}
          size="sm"
          label={t('tracker.group.fold')}
          onMouseDown={(event) => event.stopPropagation()}
          onClick={onFold}
        />
        <ActionsMenu label={t('tracker.group.menu')} items={items} />
      </span>
    </header>
  )
}
