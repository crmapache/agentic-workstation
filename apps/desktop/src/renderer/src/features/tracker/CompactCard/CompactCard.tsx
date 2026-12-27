import { clsx } from 'clsx'
import { Flag, Lock, Clock, CirclePlay, MessageCircle } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { openWaits } from '@shared/tracker-waits'

import { letterCase } from '@agentic-workstation/ui/Badge.utils'
import { ChoiceMark } from '@agentic-workstation/ui/ChoiceMark'

import { useDueLabel } from '../tracker.hooks'
import { dueInDay } from '../tracker.utils'
import { ActionsMenu } from '../ActionsMenu/ActionsMenu'
import { useBoard } from '../Board/Board.context'
import { useCardMenu, useCardParts } from '../CardTile/CardTile.hooks'
import styles from './CompactCard.module.scss'
import type { CompactCardProps } from './CompactCard.types'
import { SubtaskCount } from './parts/SubtaskCount'

/**
 * Мелкая карточка дня, которому на неделе досталось мало места (ADR 0289): галочка с номером
 * строкой, под ними заголовок и метки знаками - без описания, ссылок и подвала сценария. Подзадачам в
 * узкой колонке не хватает места: их счёт раскрывает список поверх доски (ADR 0296). Ведёт себя
 * так же, как CardTile, а чего на ней нет - в её окне.
 */
export const CompactCard = ({ card, groupId }: CompactCardProps) => {
  const { t } = useTranslation()
  const { today } = useBoard()
  const { isLit, isDragging, frame, titleButton, checkButton } = useCardParts(card)
  const items = useCardMenu({ card, groupId })
  const dueLabel = useDueLabel(card.day, today)
  const due = dueInDay(card, today)
  const isLate = due === 'whole' && !card.repeat
  const hasPriority = card.priority < 4 && !card.done

  return (
    <div
      data-card={card.id}
      data-group={groupId}
      className={clsx(
        styles.card,
        card.done && styles.done,
        card.blocked && styles.blocked,
        isLit && styles.pointed,
        isDragging && styles.dragging,
      )}
      {...frame}>
      <div className={styles.top}>
        {card.blocked ? (
          <Lock
            className={styles.lock}
            role="img"
            aria-label={t('tracker.card.waitsLock', { waits: openWaits(card).join(', ') })}
          />
        ) : (
          <button
            type="button"
            className={styles.check}
            aria-pressed={card.done}
            aria-label={card.done ? t('tracker.card.markUndone') : t('tracker.card.markDone')}
            {...checkButton}>
            <ChoiceMark shape="square" checked={card.done} tone="success" />
          </button>
        )}
        {card.number !== null && <span className={styles.number}>{`#${card.number}`}</span>}
        <span className={styles.menu}>
          <ActionsMenu label={t('tracker.card.menu', { title: card.title })} items={items} />
        </span>
      </div>
      <button
        type="button"
        className={styles.title}
        data-case={letterCase(card.title)}
        {...titleButton}>
        {card.title}
      </button>
      {(due || hasPriority || card.doing || card.comments > 0 || card.subtasks.length > 0) && (
        <div className={styles.marks}>
          {card.subtasks.length > 0 && <SubtaskCount card={card} today={today} />}
          {card.doing && (
            <span className={clsx(styles.mark, styles.doing)}>
              <CirclePlay role="img" aria-label={t('tracker.card.doing')} />
            </span>
          )}
          {due && (
            <span className={clsx(styles.mark, isLate && styles.late)}>
              <Clock aria-hidden />
              <span className={styles.value}>{due === 'time' ? card.day?.time : dueLabel}</span>
            </span>
          )}
          {hasPriority && (
            <span className={clsx(styles.mark, styles[`priority${card.priority}`])}>
              <Flag aria-hidden />
              <span className={styles.value}>
                {t('tracker.priority.short', { level: card.priority })}
              </span>
            </span>
          )}
          {card.comments > 0 && (
            <span className={styles.mark}>
              <MessageCircle
                role="img"
                aria-label={t('tracker.card.comments', { count: card.comments })}
              />
              <span className={styles.value}>{card.comments}</span>
            </span>
          )}
        </div>
      )}
    </div>
  )
}
