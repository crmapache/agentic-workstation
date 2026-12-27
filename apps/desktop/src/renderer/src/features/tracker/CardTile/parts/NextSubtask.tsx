import { useRef, useState, useEffect } from 'react'
import type { MouseEvent } from 'react'
import { clsx } from 'clsx'
import { ChevronDown } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { subtasksHold, subtaskProgress } from '@shared/tracker-subtasks'

import { ChoiceMark } from '@agentic-workstation/ui/ChoiceMark'

import styles from '../CardTile.module.scss'
import type { NextSubtaskProps } from '../CardTile.types'
import { SUBTASK_SETTLE_MS } from '../../tracker.constants'
import { useTrackerStore } from '../../tracker.store'
import { SubtaskList } from '../../SubtaskList/SubtaskList'
import { SubtaskRow } from '../../SubtaskList/parts/SubtaskRow'

const keepCard = (event: MouseEvent) => event.stopPropagation()

/**
 * Какая подзадача стоит на плитке: отмеченная гаснет на глазах и только потом уступает место
 * следующей - иначе строка подменилась бы под рукой, и второе нажатие отметило бы не ту.
 */
const useShown = (nextId: string | null, isShownDone: (id: string) => boolean): string | null => {
  const [shownId, setShownId] = useState(nextId)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const wait = shownId !== null && isShownDone(shownId) ? SUBTASK_SETTLE_MS : 0

  useEffect(() => {
    if (nextId === shownId) return

    timer.current = setTimeout(() => setShownId(nextId), wait)

    return () => clearTimeout(timer.current)
  }, [nextId, shownId, wait])

  return shownId
}

/**
 * Полоса подзадач внизу плитки (ADR 0296, вариант «Что дальше»): следующая с галочкой, справа счёт.
 * Счёт раскрывает все подзадачи здесь же и помнит это за карточкой. Всё отмечено - строка об этом:
 * карточку закрывает человек, а не последняя галочка.
 */
export const NextSubtask = ({ card, next, day, today }: NextSubtaskProps) => {
  const { t } = useTranslation()
  const isSpread = useTrackerStore((state) => state.spread[card.id] === true)
  const spreadCard = useTrackerStore((state) => state.spreadCard)
  const { done, count } = subtaskProgress(card.subtasks)
  const shownId = useShown(
    next?.id ?? null,
    (id) => card.subtasks.find((one) => one.id === id)?.done === true,
  )
  const shown = card.subtasks.find((one) => one.id === shownId)

  return (
    <div className={styles.subtasks} onMouseDown={keepCard} onClick={keepCard} role="presentation">
      <div className={clsx(styles.next, isSpread && styles.spread)}>
        <div key={isSpread ? 'all' : shown?.id} className={styles.nextRow}>
          {isSpread ? (
            <span className={styles.subtasksTitle}>{t('tracker.subtasks.title')}</span>
          ) : shown ? (
            <SubtaskRow
              card={card}
              subtask={shown}
              today={today}
              day={day}
              isWaitShown={subtasksHold(card.subtasks)}
              isShort
            />
          ) : (
            <span className={styles.allDone}>
              <ChoiceMark shape="square" checked tone="success" />
              <span className={styles.allDoneText}>{t('tracker.subtasks.allDone')}</span>
            </span>
          )}
        </div>
        <button
          type="button"
          className={styles.subtasksCount}
          aria-expanded={isSpread}
          aria-label={t(isSpread ? 'tracker.subtasks.fold' : 'tracker.subtasks.showAll', {
            done,
            count,
          })}
          onClick={() => spreadCard(card.id, !isSpread)}>
          <span className={clsx(styles.countText, done === count && styles.countDone)}>
            {`${done}/${count}`}
          </span>
          <ChevronDown
            className={clsx(styles.chevron, isSpread && styles.chevronOpen)}
            aria-hidden
          />
        </button>
      </div>
      {isSpread && (
        <div className={styles.allSubtasks}>
          <SubtaskList card={card} today={today} />
        </div>
      )}
    </div>
  )
}
