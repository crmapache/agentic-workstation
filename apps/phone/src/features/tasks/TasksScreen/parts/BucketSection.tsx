import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import type {
  ClockFormatWire,
  TrackerTaskWire,
} from '@agentic-workstation/remote-protocol/planning-wire-types'
import { Section } from '@agentic-workstation/ui/Section'

import type { BucketGroup } from '../TasksScreen.types'
import { FOLDED, FOLDED_ROWS } from '../TasksScreen.utils'
import { ListGroup } from '../../../../shell/ListGroup/ListGroup'
import { ListRow } from '../../../../shell/ListRow/ListRow'
import { TaskRow } from '../../../../shell/TaskRow/TaskRow'

/**
 * Корзина задач разделом: просрочено, сегодня, завтра… «Позже» и «без срока» свёрнуты до пары
 * строк: утром важно, что делать сейчас. Под заголовком задачи - проект и поток.
 */
export const BucketSection = ({
  group,
  today,
  clock,
  placeOf,
  onOpen,
}: {
  group: BucketGroup
  today: string
  clock: ClockFormatWire
  placeOf: (task: TrackerTaskWire) => string
  onOpen: (task: TrackerTaskWire) => void
}) => {
  const { t } = useTranslation()
  const [isOpen, setIsOpen] = useState(!FOLDED.has(group.bucket))
  const title = t(`tasks.buckets.${group.bucket}`)
  const shown = isOpen ? group.tasks : group.tasks.slice(0, FOLDED_ROWS)

  return (
    <Section size="sm" title={title} count={group.tasks.length}>
      <ListGroup label={title}>
        {shown.map((task) => (
          <TaskRow
            key={task.id}
            task={task}
            today={today}
            clock={clock}
            place={placeOf(task)}
            onOpen={() => onOpen(task)}
          />
        ))}
        {shown.length < group.tasks.length && (
          <ListRow
            title={t('tasks.showMore', { count: group.tasks.length - shown.length })}
            muted
            onClick={() => setIsOpen(true)}
          />
        )}
      </ListGroup>
    </Section>
  )
}
