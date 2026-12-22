import { useState } from 'react'
import { clsx } from 'clsx'
import { Lock } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { numberedTitle } from '@shared/tracker-link'

import { letterCase } from '@agentic-workstation/ui/Badge.utils'
import { ChoiceMark } from '@agentic-workstation/ui/ChoiceMark'
import { Fold } from '@agentic-workstation/ui/Fold'

import styles from '../CardModal.module.scss'
import type { CardViewProps } from '../CardModal.types'
import { CardComments } from '../../CardComments/CardComments'
import { CardNumber } from '../../CardNumber/CardNumber'
import { CardDescription } from './CardDescription'
import { CardFacts } from './CardFacts'

/**
 * Карточка на чтение (окно открывается так): слева галочка «сделано» с номером (ADR 0229),
 * заголовком и подзаголовком, под ними описание ровным текстом шириной для чтения и лог
 * комментариев с полем нового (ADR 0236), справа - свойства. Есть комментарии - длинное описание
 * свёрнуто до первых строк, чтобы последние из них были видны сразу (ADR 0268). Галочка работает и
 * здесь, как на плитке, и у закрытой карточки тоже: «сделано» ей можно (ADR 0110). У ждущей (ADR 0230) на её месте замок, а над заголовком - кого она ждёт и что
 * ей пока нельзя. Остальное правится кнопкой Edit.
 */
export const CardView = ({ card, today, onToggleDone }: CardViewProps) => {
  const { t } = useTranslation()
  // Решается при открытии: первый комментарий, отправленный отсюда, не сворачивает описание, которое
  // человек читает.
  const [folds] = useState(card.comments > 0)
  const waits = card.blockers.filter((one) => !one.done)

  return (
    <div className={styles.view}>
      <div className={styles.main}>
        {card.blocked && (
          <p className={styles.waitLine}>
            <Lock className={styles.waitIcon} aria-hidden />
            <span className={styles.lockText}>
              {t('tracker.cardModal.waitLine', {
                count: waits.length,
                cards: waits.map((one) => numberedTitle(one)).join(', '),
              })}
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
        <CardComments card={card} />
      </div>
      <CardFacts card={card} today={today} />
    </div>
  )
}
