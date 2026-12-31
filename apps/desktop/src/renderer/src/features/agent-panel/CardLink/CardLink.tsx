import { useTranslation } from 'react-i18next'

import { TextLink } from '../TextLink/TextLink'
import { useShowCard } from '../../../state/show-card.context'
import type { CardLinkProps } from './CardLink.types'

/**
 * Номер карточки трекера в тексте чата (ADR 0313): нажатие показывает её на доске - листает к ней и
 * обводит, окна не открывает. Без раскладки окна (витрина) - просто текст.
 */
export const CardLink = ({ card, children }: CardLinkProps) => {
  const { t } = useTranslation()
  const showCard = useShowCard()

  if (!showCard) return children

  return (
    <TextLink title={card.title} action={t('agentPanel.cards.show')} onOpen={() => showCard(card)}>
      {children}
    </TextLink>
  )
}
