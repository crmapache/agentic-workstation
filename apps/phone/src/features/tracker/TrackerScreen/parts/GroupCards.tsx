import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import type {
  ClockFormatWire,
  TrackerGroupWire,
} from '@agentic-workstation/remote-protocol/planning-wire-types'
import { Section } from '@agentic-workstation/ui/Section'

import styles from '../TrackerScreen.module.scss'
import { ListGroup } from '../../../../shell/ListGroup/ListGroup'
import { ListRow } from '../../../../shell/ListRow/ListRow'
import { TaskRow } from '../../../../shell/TaskRow/TaskRow'

/**
 * Колонка доски разделом: открытые карточки по порядку доски, сделанные - свёрнуты строкой
 * «N done» (нажатие раскрывает). Сделанные, которые IDE не прислала (доска не влезла в кадр), -
 * тихой строкой без нажатия: они в окне IDE.
 */
export const GroupCards = ({
  group,
  isToday,
  today,
  clock,
  onOpen,
}: {
  group: TrackerGroupWire
  /** Колонка «сегодня»: доска открывается на ней. */
  isToday: boolean
  today: string
  clock: ClockFormatWire
  onOpen: (cardId: string) => void
}) => {
  const { t } = useTranslation()
  const [isDoneShown, setIsDoneShown] = useState(false)
  const open = group.cards.filter((card) => !card.done)
  const done = group.cards.filter((card) => card.done)
  const total = group.cards.length + group.hiddenDone
  const title = group.day === today ? t('tracker.todayGroup', { title: group.title }) : group.title
  const row = (card: (typeof group.cards)[number]) => (
    <TaskRow key={card.id} task={card} today={today} clock={clock} onOpen={() => onOpen(card.id)} />
  )

  return (
    <div className={styles.group} data-today={isToday || undefined}>
      <Section
        size="sm"
        title={title}
        count={total > 0 ? t('tracker.openOf', { open: open.length, total }) : undefined}>
        {total === 0 ? (
          <p className={styles.empty}>{t('tracker.noTasks')}</p>
        ) : (
          <ListGroup label={group.title}>
            {open.map(row)}
            {isDoneShown && done.map(row)}
            {!isDoneShown && done.length > 0 && (
              <ListRow
                title={t('tracker.doneCount', { count: done.length })}
                muted
                onClick={() => setIsDoneShown(true)}
              />
            )}
            {group.hiddenDone > 0 && (
              <ListRow title={t('tracker.hiddenDone', { count: group.hiddenDone })} muted />
            )}
          </ListGroup>
        )}
      </Section>
    </div>
  )
}
