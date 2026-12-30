import type { KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'

import { Tooltip } from '@agentic-workstation/ui/Tooltip'

import { useShowCard } from '../../../state/show-card.context'
import styles from './CardLink.module.scss'
import type { CardLinkProps } from './CardLink.types'

/**
 * Номер карточки трекера в тексте чата (ADR 0313): нажатие показывает её на доске - листает к ней и
 * обводит, окна не открывает. В подсказке - заголовок карточки: видно, о чём номер, не уходя из чата.
 * Не <button>, а роль: номер выделяют мышью и цитируют, а текст кнопки браузер выделять не даёт.
 * Без раскладки окна (витрина) - просто текст.
 */
export const CardLink = ({ card, children }: CardLinkProps) => {
  const { t } = useTranslation()
  const showCard = useShowCard()

  if (!showCard) return children

  // Нажатие, которым кончилось выделение, - это выделение, а не переход.
  const handleClick = () => {
    if (window.getSelection()?.isCollapsed === false) return
    showCard(card)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== 'Enter' && event.key !== ' ') return
    event.preventDefault()
    showCard(card)
  }

  return (
    <Tooltip label={card.title}>
      <span
        role="button"
        tabIndex={0}
        aria-description={t('agentPanel.cards.show')}
        className={styles.cardLink}
        onClick={handleClick}
        onKeyDown={handleKeyDown}>
        {children}
      </span>
    </Tooltip>
  )
}
