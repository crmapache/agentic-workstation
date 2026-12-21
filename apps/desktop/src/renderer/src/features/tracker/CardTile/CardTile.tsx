import type { MouseEvent, KeyboardEvent } from 'react'
import { useMemo } from 'react'
import { clsx } from 'clsx'
import { useTranslation } from 'react-i18next'

import { numberedTitle } from '@shared/tracker-link'

import { letterCase } from '@agentic-workstation/ui/Badge.utils'
import { ChoiceMark } from '@agentic-workstation/ui/ChoiceMark'

import { useTrackerActions } from '../tracker.actions'
import { useTrackerStore } from '../tracker.store'
import { ActionsMenu } from '../ActionsMenu/ActionsMenu'
import { useBoard } from '../Board/Board.context'
import { CardNumber } from '../CardNumber/CardNumber'
import { useCardMenu } from './CardTile.hooks'
import styles from './CardTile.module.scss'
import type { CardTileProps } from './CardTile.types'
import { cardPreview } from './CardTile.utils'
import { CardMeta } from './parts/CardMeta'
import { CardScenario } from './parts/CardScenario'
import { WaitLock } from './parts/WaitLock'
import { WaitsStrip } from './parts/WaitsStrip'

/**
 * Карточка задачи: галочка, номер первым словом заголовка (ADR 0229), подзаголовок, начало
 * описания без адресов, метки и подвал сценария с прогоном (ADR 0183). Ждущая (ADR 0230) - с
 * полосой «Waits for» сверху, замком вместо галочки и тише остального. Выполненная остаётся на
 * своём месте, только гаснет. Нажатие открывает её окно, перетаскивание - переносит; Alt+стрелки
 * сдвигают на шаг. Все действия - в меню «⋯»: вторая кнопка рядом закрывала заголовок.
 */
export const CardTile = ({ card, groupId }: CardTileProps) => {
  const { t } = useTranslation()
  const { press, draggingId, reveal, today, moveBy } = useBoard()
  const { apply } = useTrackerActions()
  const edit = useTrackerStore((state) => state.edit)
  const isPointed = useTrackerStore((state) => state.pointed === card.id)
  const source = { kind: 'card' as const, id: card.id }
  const items = useCardMenu({ card })
  const preview = useMemo(() => cardPreview(card.description), [card.description])

  const handleOpen = () => edit({ kind: 'card', cardId: card.id })
  // Заголовок - кнопка для клавиатуры: открывает сам и не даёт нажатию дойти до плитки,
  // иначе окно открывалось бы дважды.
  const handleTitleClick = (event: MouseEvent) => {
    event.stopPropagation()
    handleOpen()
  }
  const handleToggle = (event: MouseEvent) => {
    event.stopPropagation()
    void apply({ kind: 'card.update', id: card.id, fields: { done: !card.done } })
  }
  const handleStop = (event: MouseEvent) => event.stopPropagation()
  const handleKey = (event: KeyboardEvent) => {
    if (!event.altKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return

    event.preventDefault()
    moveBy(source, event.key === 'ArrowUp' ? -1 : 1)
  }

  return (
    <div
      data-card={card.id}
      data-group={groupId}
      className={clsx(
        styles.card,
        card.done && styles.done,
        card.blocked && styles.blocked,
        (isPointed || reveal?.cardId === card.id) && styles.pointed,
        draggingId === card.id && styles.dragging,
      )}
      onMouseDown={(event) => press(event, source)}
      onClick={handleOpen}>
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
            onMouseDown={handleStop}
            onClick={handleToggle}>
            <ChoiceMark shape="square" checked={card.done} tone="success" />
          </button>
        )}
        <div className={styles.text}>
          <button
            type="button"
            className={styles.title}
            data-case={letterCase(numberedTitle(card))}
            onClick={handleTitleClick}
            onKeyDown={handleKey}>
            <CardNumber number={card.number} size="sm" />
            {card.title}
          </button>
          {card.subtitle && <span className={styles.subtitle}>{card.subtitle}</span>}
        </div>
        {preview.text && <p className={styles.description}>{preview.text}</p>}
        <CardMeta card={card} today={today} preview={preview} />
        <div className={styles.actions}>
          <ActionsMenu label={t('tracker.card.menu', { title: card.title })} items={items} />
        </div>
      </div>
      <CardScenario card={card} />
    </div>
  )
}
