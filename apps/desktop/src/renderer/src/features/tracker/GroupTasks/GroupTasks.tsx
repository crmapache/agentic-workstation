import { Button } from '@agentic-workstation/ui/Button'

import { CardTile } from '../CardTile/CardTile'
import { CompactCard } from '../CompactCard/CompactCard'
import { SortNotice } from '../SortNotice/SortNotice'
import styles from './GroupTasks.module.scss'
import type { GroupTasksProps } from './GroupTasks.types'
import { AddTask } from './parts/AddTask'

/**
 * Карточки группы сверху вниз - одинаково у колонки канбана и дня недельного листа: плашка
 * сортировки ИИ, карточки, кнопка спрятанного и место, куда бросают в конец. Кто кого ждёт, видно на
 * самих карточках (ADR 0230), а не местом.
 */
export const GroupTasks = ({
  group,
  shown,
  moreLabel,
  onMore,
  compact = false,
  withAdd = false,
}: GroupTasksProps) => {
  const visible = new Set(shown.map((card) => card.id))
  const lastShown = group.tasks.findLastIndex((card) => visible.has(card.id))
  const isCut = shown.length < group.tasks.length

  return (
    <div className={styles.tasks} data-group-body="">
      <SortNotice groupId={group.id} compact={compact} />
      {shown.map((card) =>
        compact ? (
          <CompactCard key={card.id} card={card} groupId={group.id} />
        ) : (
          <CardTile key={card.id} card={card} groupId={group.id} inDay={group.isDay} />
        ),
      )}
      <div
        className={styles.end}
        data-group-end=""
        data-next={isCut ? group.tasks[lastShown + 1]?.id : undefined}
        data-align-ignore="Кнопки стоят под своей колонкой, а колонки разной высоты">
        {isCut && (
          <Button variant="ghost" size="sm" onClick={onMore}>
            {moreLabel}
          </Button>
        )}
        {withAdd && <AddTask groupId={group.id} compact={compact} />}
      </div>
    </div>
  )
}
