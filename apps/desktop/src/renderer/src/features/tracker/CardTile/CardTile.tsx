import { useMemo } from 'react'
import { clsx } from 'clsx'
import { useTranslation } from 'react-i18next'

import { nextSubtask } from '@shared/tracker-subtasks'
import { numberedTitle } from '@shared/tracker-text'

import { letterCase } from '@agentic-workstation/ui/Badge.utils'
import { ChoiceMark } from '@agentic-workstation/ui/ChoiceMark'

import { useTrackerStore } from '../tracker.store'
import { ActionsMenu } from '../ActionsMenu/ActionsMenu'
import { useBoard } from '../Board/Board.context'
import { CardNumber } from '../CardNumber/CardNumber'
import { isoDay } from '../../../lib/dates.utils'
import { useCardMenu, useCardParts } from './CardTile.hooks'
import styles from './CardTile.module.scss'
import type { CardTileProps } from './CardTile.types'
import { cardPreview } from './CardTile.utils'
import { CardMeta } from './parts/CardMeta'
import { CardScenario } from './parts/CardScenario'
import { NextSubtask } from './parts/NextSubtask'
import { WaitLock } from './parts/WaitLock'
import { WaitsStrip } from './parts/WaitsStrip'

/**
 * Карточка задачи: галочка, номер первым словом заголовка (ADR 0229), подзаголовок, начало
 * описания без адресов, метки, следующая подзадача (ADR 0296) и подвал сценария с прогоном (ADR 0183). Ждущая (ADR 0230) - с
 * полосой «Waits for» сверху, замком вместо галочки и тише остального. Выполненная остаётся на
 * своём месте, только гаснет. Нажатие открывает её окно, перетаскивание - переносит; Alt+стрелки
 * сдвигают на шаг. Все действия - в меню «⋯»: вторая кнопка рядом закрывала заголовок. В узкой
 * колонке дня - CompactCard.
 */
export const CardTile = ({ card, groupId, inDay }: CardTileProps) => {
  const { t } = useTranslation()
  const { today } = useBoard()
  const { isLit, isDragging, frame, titleButton, checkButton } = useCardParts(card)
  const items = useCardMenu({ card, groupId })
  const preview = useMemo(() => cardPreview(card.description), [card.description])
  const isSpread = useTrackerStore((state) => state.spread[card.id] === true)
  const day = inDay ? (card.day?.date ?? null) : null
  const next = nextSubtask(card, day, isoDay(today))
  const isDayShown = !isSpread && next?.due != null && next.due.date === card.day?.date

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
      {card.blocked && <WaitsStrip card={card} />}
      <div className={styles.body}>
        {card.blocked ? (
          <WaitLock card={card} />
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
        <div className={styles.text}>
          <button
            type="button"
            className={styles.title}
            data-case={letterCase(numberedTitle(card))}
            {...titleButton}>
            <CardNumber number={card.number} size="sm" />
            {card.title}
          </button>
          {card.subtitle && <span className={styles.subtitle}>{card.subtitle}</span>}
        </div>
        {preview.text && (
          <p
            className={styles.description}
            data-align-ignore="Видны две строки описания, остальное обрезано: галочка подзадачи ниже - не его знак">
            {preview.text}
          </p>
        )}
        <CardMeta
          card={card}
          today={today}
          preview={preview}
          inDay={inDay}
          isDayShown={isDayShown}
        />
        <div className={styles.actions}>
          <ActionsMenu label={t('tracker.card.menu', { title: card.title })} items={items} />
        </div>
      </div>
      {card.subtasks.length > 0 && <NextSubtask card={card} next={next} day={day} today={today} />}
      <CardScenario card={card} />
    </div>
  )
}
