import { clsx } from 'clsx'
import { Pencil, Trash2, ArrowUp, ArrowDown, ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { letterCase } from '@agentic-workstation/ui/Badge.utils'

import { useTrackerActions } from '../tracker.actions'
import { useTrackerStore } from '../tracker.store'
import { ActionsMenu } from '../ActionsMenu/ActionsMenu'
import type { ActionItem } from '../ActionsMenu/ActionsMenu.types'
import { useBoard } from '../Board/Board.context'
import styles from './FlowSection.module.scss'
import type { FlowSectionProps } from './FlowSection.types'
import { GroupsRow } from './parts/GroupsRow'

/**
 * Поток - лист доски (ADR 0223): шапка полосой сверху и под линией ряд групп, который листается
 * вбок своей полосой у низа экрана. Стрелка, заголовок, счётчик и меню стоят на строке заголовка
 * (счётчик - на его базовой линии), подзаголовок - под ней. Нажатие на шапку сворачивает и разворачивает поток (это помнится между
 * запусками), за неё же поток тянут.
 */
export const FlowSection = ({ flow, projectId }: FlowSectionProps) => {
  const { t } = useTranslation()
  const { press, draggingId, moveBy } = useBoard()
  const { apply } = useTrackerActions()
  const collapsed = useTrackerStore((state) => state.collapsed[flow.id] === true)
  const toggleFlow = useTrackerStore((state) => state.toggleFlow)
  const edit = useTrackerStore((state) => state.edit)
  const source = { kind: 'flow' as const, id: flow.id }
  const tasks = flow.groups.reduce(
    (sum, group) => sum + group.tasks.reduce((cards, task) => cards + 1 + task.followUps.length, 0),
    0,
  )
  const summary = t('tracker.flow.summary', {
    groups: t('tracker.flow.groups', { count: flow.groups.length }),
    tasks: t('tracker.flow.tasks', { count: tasks }),
  })
  const items: ActionItem[] = [
    {
      key: 'edit',
      icon: Pencil,
      label: t('tracker.flow.edit'),
      onSelect: () => edit({ kind: 'flow', id: flow.id, projectId }),
    },
    {
      key: 'up',
      icon: ArrowUp,
      label: t('tracker.flow.moveUp'),
      onSelect: () => moveBy(source, -1),
    },
    {
      key: 'down',
      icon: ArrowDown,
      label: t('tracker.flow.moveDown'),
      onSelect: () => moveBy(source, 1),
    },
    {
      key: 'delete',
      icon: Trash2,
      label: t('tracker.flow.delete'),
      danger: true,
      onSelect: () => void apply({ kind: 'flow.delete', id: flow.id }),
    },
  ]

  return (
    <section
      className={clsx(styles.flow, draggingId === flow.id && styles.dragging)}
      data-flow={flow.id}
      aria-label={flow.title}>
      <header className={styles.header} onMouseDown={(event) => press(event, source)}>
        <button
          type="button"
          className={styles.toggle}
          aria-expanded={!collapsed}
          aria-label={
            collapsed
              ? t('tracker.flow.expand', { title: flow.title })
              : t('tracker.flow.collapse', { title: flow.title })
          }
          onClick={() => toggleFlow(flow.id)}>
          <ChevronRight className={clsx(styles.chevron, !collapsed && styles.open)} aria-hidden />
          <span className={styles.title} data-case={letterCase(flow.title)}>
            {flow.title}
          </span>
          {flow.subtitle && <span className={styles.subtitle}>{flow.subtitle}</span>}
        </button>
        <span className={styles.meta}>
          <span className={styles.count} data-case={letterCase(summary)}>
            {summary}
          </span>
          <ActionsMenu label={t('tracker.flow.menu')} items={items} />
        </span>
      </header>
      {!collapsed && <GroupsRow flow={flow} />}
    </section>
  )
}
