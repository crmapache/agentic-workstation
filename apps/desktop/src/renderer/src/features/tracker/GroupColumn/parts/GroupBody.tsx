import { useState } from 'react'
import { Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'

import styles from '../GroupColumn.module.scss'
import type { GroupBodyProps } from '../GroupColumn.types'
import { useTrackerActions } from '../../tracker.actions'
import { CardTile } from '../../CardTile/CardTile'
import { QuickAdd } from '../../QuickAdd/QuickAdd'
import { SortNotice } from '../../SortNotice/SortNotice'

/**
 * Тело группы: задачи сверху вниз и «Add task» под ними, над ними - плашка сортировки ИИ. Кто кого ждёт, видно на самих карточках
 * (ADR 0230), а не местом: ждать можно задачу из любой группы.
 */
export const GroupBody = ({ group }: GroupBodyProps) => {
  const { t } = useTranslation()
  const { apply } = useTrackerActions()
  const [adding, setAdding] = useState(false)

  const handleAdd = async (title: string) =>
    (await apply({ kind: 'card.create', groupId: group.id, fields: { title } })).ok

  return (
    <div className={styles.body} data-group-body="">
      <SortNotice groupId={group.id} />
      {group.tasks.map((card) => (
        <CardTile key={card.id} card={card} groupId={group.id} />
      ))}
      <div
        className={styles.end}
        data-group-end=""
        data-align-ignore="Add task стоит под своей колонкой, а колонки разной высоты">
        {adding ? (
          <QuickAdd
            placeholder={t('tracker.card.taskPlaceholder')}
            onAdd={handleAdd}
            onClose={() => setAdding(false)}
          />
        ) : (
          <Button variant="dashed" size="sm" icon={Plus} onClick={() => setAdding(true)}>
            {t('tracker.group.addTask')}
          </Button>
        )}
      </div>
    </div>
  )
}
