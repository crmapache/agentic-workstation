import { useState } from 'react'
import { Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'

import styles from '../KanbanBoard.module.scss'
import { useTrackerActions } from '../../tracker.actions'
import { QuickAdd } from '../../QuickAdd/QuickAdd'

/** «New column» в конце доски: название и Enter - колонка готова. */
export const NewColumn = ({ listId }: { listId: string }) => {
  const { t } = useTranslation()
  const { apply } = useTrackerActions()
  const [adding, setAdding] = useState(false)

  const handleAdd = async (title: string) => {
    const { ok } = await apply({ kind: 'group.create', listId, title })

    if (ok) setAdding(false)

    return ok
  }

  return (
    <div className={styles.newColumn} data-row-end="">
      {adding ? (
        <QuickAdd
          placeholder={t('tracker.group.titlePlaceholder')}
          onAdd={handleAdd}
          onClose={() => setAdding(false)}
        />
      ) : (
        <Button variant="dashed" size="sm" icon={Plus} onClick={() => setAdding(true)}>
          {t('tracker.group.new')}
        </Button>
      )}
    </div>
  )
}
