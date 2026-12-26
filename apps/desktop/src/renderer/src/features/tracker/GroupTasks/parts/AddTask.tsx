import { useState } from 'react'
import { Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'

import type { AddTaskProps } from '../GroupTasks.types'
import { useTrackerActions } from '../../tracker.actions'
import { QuickAdd } from '../../QuickAdd/QuickAdd'

/** «Add task» группы: кнопка становится полем, имя и Enter - карточка в конце группы. */
export const AddTask = ({ groupId, compact = false }: AddTaskProps) => {
  const { t } = useTranslation()
  const { apply } = useTrackerActions()
  const [adding, setAdding] = useState(false)

  const handleAdd = async (title: string) =>
    (await apply({ kind: 'card.create', groupId, fields: { title } })).ok

  if (adding)
    return (
      <QuickAdd
        placeholder={t(compact ? 'tracker.card.taskShort' : 'tracker.card.taskPlaceholder')}
        onAdd={handleAdd}
        onClose={() => setAdding(false)}
      />
    )

  return (
    <Button variant="dashed" size="sm" icon={Plus} onClick={() => setAdding(true)}>
      {t(compact ? 'tracker.group.addShort' : 'tracker.group.addTask')}
    </Button>
  )
}
