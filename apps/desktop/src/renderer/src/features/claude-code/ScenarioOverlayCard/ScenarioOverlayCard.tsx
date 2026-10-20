import type { FormEvent } from 'react'
import { useRef } from 'react'
import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { IconButton } from '@amazing-ide/ui/IconButton'

import { useOverlayCard } from './ScenarioOverlayCard.hooks'
import styles from './ScenarioOverlayCard.module.scss'
import type { ScenarioOverlayCardProps } from './ScenarioOverlayCard.types'

/**
 * Карточка формы поверх хаба (Overlay в ACC): заголовок с подзаголовком и крестиком, тело,
 * подвал - слово о том, что будет, слева и кнопки справа. Закрывает только хаб, а не всё окно,
 * как модальный Dialog: модель пишет сценарий минутами, и остальная IDE в это время в работе.
 * Встаёт поверх ближайшего родителя с position: relative.
 */
export const ScenarioOverlayCard = ({
  title,
  subtitle,
  note,
  actions,
  children,
  onSubmit,
  onClose,
}: ScenarioOverlayCardProps) => {
  const { t } = useTranslation()
  const ref = useRef<HTMLFormElement>(null)
  const handleKeyDown = useOverlayCard(ref, onClose)

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    onSubmit?.()
  }

  return (
    <>
      <div className={styles.scrim} aria-hidden />
      <form
        ref={ref}
        role="dialog"
        aria-label={title}
        tabIndex={-1}
        className={styles.card}
        onSubmit={handleSubmit}
        onKeyDown={handleKeyDown}>
        <div className={styles.head}>
          <div className={styles.titles}>
            <span className={styles.title}>{title}</span>
            {subtitle && <span className={styles.subtitle}>{subtitle}</span>}
          </div>
          <IconButton
            icon={X}
            size="sm"
            label={t('claudeCode.scenarios.forms.close')}
            onClick={onClose}
          />
        </div>
        <div className={styles.body}>{children}</div>
        {actions && (
          <div className={styles.foot}>
            <span className={styles.note}>{note}</span>
            <span className={styles.actions}>{actions}</span>
          </div>
        )}
      </form>
    </>
  )
}
