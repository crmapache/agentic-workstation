import { useState } from 'react'
import { Plus, ListStart } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type {
  ClockFormatWire,
  TrackerGroupWire,
} from '@agentic-workstation/remote-protocol/planning-wire-types'
import { IconButton } from '@agentic-workstation/ui/IconButton'
import { Section } from '@agentic-workstation/ui/Section'

import styles from '../TrackerScreen.module.scss'
import { ListGroup } from '../../../../shell/ListGroup/ListGroup'
import { ListRow } from '../../../../shell/ListRow/ListRow'
import { TaskRow } from '../../../../shell/TaskRow/TaskRow'

/**
 * Колонка доски разделом: открытые карточки по порядку доски, сделанные - свёрнуты строкой
 * «N done» (нажатие раскрывает). Сделанные, которые IDE не прислала (доска не влезла в кадр), -
 * тихой строкой без нажатия: они в окне IDE. У IDE, что принимает правку с телефона (ADR 0259), в
 * шапке колонки - новая карточка и вся колонка в очередь.
 */
export const GroupCards = ({
  group,
  isToday,
  today,
  clock,
  onOpen,
  onNew,
  onSend,
}: {
  group: TrackerGroupWire
  /** Колонка «сегодня»: доска открывается на ней. */
  isToday: boolean
  today: string
  clock: ClockFormatWire
  onOpen: (cardId: string) => void
  /** Новая карточка в колонке; нет - IDE правку с телефона не принимает. */
  onNew?: ((groupId: string) => void) | undefined
  onSend?: ((groupId: string) => void) | undefined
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
        count={total > 0 ? t('tracker.openOf', { open: open.length, total }) : undefined}
        actions={
          (onNew || onSend) && (
            <>
              {onSend && open.length > 0 && (
                <IconButton
                  icon={ListStart}
                  size="touch"
                  label={t('cardEdit.actions.sendGroup', { group: group.title })}
                  onClick={() => onSend(group.id)}
                />
              )}
              {onNew && (
                <IconButton
                  icon={Plus}
                  size="touch"
                  label={t('cardEdit.actions.newCard', { group: group.title })}
                  onClick={() => onNew(group.id)}
                />
              )}
            </>
          )
        }>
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
