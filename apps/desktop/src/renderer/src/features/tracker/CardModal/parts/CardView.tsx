import { useState } from 'react'
import { clsx } from 'clsx'
import { Lock } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { numberedTitle } from '@shared/tracker-text'
import { openWaits, isHeldOutside } from '@shared/tracker-waits'

import { letterCase } from '@agentic-workstation/ui/Badge.utils'
import { ChoiceMark } from '@agentic-workstation/ui/ChoiceMark'
import { Fold } from '@agentic-workstation/ui/Fold'

import styles from '../CardModal.module.scss'
import { useCardSubtasks } from '../CardModal.subtasks.hooks'
import type { CardViewProps } from '../CardModal.types'
import { CardComments } from '../../CardComments/CardComments'
import { CardNumber } from '../../CardNumber/CardNumber'
import { SubtaskEditor } from '../../SubtaskEditor/SubtaskEditor'
import { CardDescription } from './CardDescription'
import { CardFacts } from './CardFacts'

/**
 * Карточка на чтение (окно открывается так): слева галочка «сделано» с номером (ADR 0229),
 * заголовком и подзаголовком, под ними описание ровным текстом шириной для чтения, подзадачи (ADR
 * 0296: правятся здесь же, без Edit) и лог комментариев с полем нового (ADR 0236), справа - свойства.
 * Есть подзадачи или комментарии - длинное описание свёрнуто до первых строк, чтобы их было видно
 * сразу (ADR 0268). Галочка работает и
 * здесь, как на плитке, и у закрытой карточки тоже: «сделано» ей можно (ADR 0110). У ждущей (ADR 0230) на её месте замок, а над заголовком - кого она ждёт и что
 * ей пока нельзя. Остальное правится кнопкой Edit.
 */
export const CardView = ({ card, today, onToggleDone }: CardViewProps) => {
  const { t } = useTranslation()
  // Решается при открытии: первый комментарий, отправленный отсюда, не сворачивает описание, которое
  // человек читает.
  const [folds] = useState(card.comments > 0 || card.subtasks.length > 0)
  const subtasks = useCardSubtasks(card)
  const waits = openWaits(card)

  return (
    <div className={styles.view}>
      <div className={styles.main}>
        {card.blocked && (
          <p className={styles.waitLine}>
            <Lock className={styles.waitIcon} aria-hidden />
            <span className={styles.lockText}>
              {t(
                isHeldOutside(card)
                  ? 'tracker.cardModal.waitLine'
                  : 'tracker.cardModal.waitLineSubtasks',
                { count: waits.length, waits: waits.join(', ') },
              )}
            </span>
          </p>
        )}
        <div className={styles.heading}>
          {card.blocked ? (
            <span className={styles.check}>
              <Lock className={styles.waitMark} aria-hidden />
            </span>
          ) : (
            <button
              type="button"
              className={styles.check}
              aria-pressed={card.done}
              aria-label={card.done ? t('tracker.card.markUndone') : t('tracker.card.markDone')}
              onClick={onToggleDone}>
              <ChoiceMark shape="square" checked={card.done} tone="success" />
            </button>
          )}
          <div className={styles.titles}>
            <h3
              className={clsx(styles.viewTitle, card.done && styles.viewDone)}
              data-case={letterCase(numberedTitle(card))}>
              <CardNumber number={card.number} size="lg" />
              {card.title}
            </h3>
            {card.subtitle && <p className={styles.viewSubtitle}>{card.subtitle}</p>}
          </div>
        </div>
        {folds ? (
          <Fold showLabel={t('common.showMore')} hideLabel={t('common.showLess')}>
            <CardDescription text={card.description} />
          </Fold>
        ) : (
          <CardDescription text={card.description} />
        )}
        <SubtaskEditor subtasks={card.subtasks} actions={subtasks} today={today} />
        <CardComments card={card} />
      </div>
      <CardFacts card={card} today={today} />
    </div>
  )
}
