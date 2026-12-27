import type { MouseEvent } from 'react'
import { clsx } from 'clsx'
import { ListChecks } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { subtaskProgress } from '@shared/tracker-subtasks'

import { Popover } from '@agentic-workstation/ui/Popover'
import { usePopover } from '@agentic-workstation/ui/Popover.hooks'

import styles from '../CompactCard.module.scss'
import type { SubtaskCountProps } from '../CompactCard.types'
import { SubtaskList } from '../../SubtaskList/SubtaskList'

/** Нажатие по счёту и по списку - не нажатие по карточке под ними. */
const keepCard = (event: MouseEvent) => event.stopPropagation()

/** Счёт подзадач мелкой карточки: раскрывает их список поверх доски, колонка дня не растёт. */
export const SubtaskCount = ({ card, today }: SubtaskCountProps) => {
  const { t } = useTranslation()
  const popover = usePopover()
  const { done, count } = subtaskProgress(card.subtasks)

  return (
    <span className={styles.subtasks} onMouseDown={keepCard} onClick={keepCard} role="presentation">
      <button
        type="button"
        className={clsx(styles.mark, styles.count, done === count && styles.countDone)}
        aria-label={t('tracker.subtasks.showAll', { done, count })}
        {...popover.triggerProps}>
        <ListChecks aria-hidden />
        <span className={styles.value}>{`${done}/${count}`}</span>
      </button>
      <Popover {...popover.popoverProps} width="md">
        {popover.isOpen && (
          <div className={styles.panel}>
            <SubtaskList card={card} today={today} />
          </div>
        )}
      </Popover>
    </span>
  )
}
