import type { ReactNode, KeyboardEvent } from 'react'
import { use, useMemo, Fragment } from 'react'
import { useTranslation } from 'react-i18next'

import { splitCardNumbers } from '@agentic-workstation/feed-rules/card-numbers'

import { CardLinksContext, ForeignNumbersContext } from './CardText.context'
import styles from './CardText.module.scss'

/** Номер карточки: нажатие открывает её экран. Не <button>: его текст не выделить для цитаты. */
const CardLink = ({ text, onOpen }: { text: string; onOpen: () => void }) => {
  const { t } = useTranslation()

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Enter') onOpen()
  }

  return (
    <span
      role="link"
      tabIndex={0}
      aria-description={t('feed.openCard')}
      className={styles.cardLink}
      onClick={onOpen}
      onKeyDown={handleKeyDown}>
      {text}
    </span>
  )
}

/**
 * Текст разговора, где «#702» - ссылка на карточку трекера, если такая есть на доске проекта (ADR
 * 0313). Правило общее с окном IDE. children - как рисовать остальной текст; нет - как есть.
 */
export const CardText = ({
  text,
  children = (words) => words,
}: {
  text: string
  children?: (words: string) => ReactNode
}) => {
  const links = use(CardLinksContext)
  const foreign = use(ForeignNumbersContext)
  const pieces = useMemo(() => {
    const skipped = new Set(foreign?.split(' ').map(Number))

    return splitCardNumbers(
      text,
      (number) => foreign !== null && !skipped.has(number) && links?.cards.has(number) === true,
    )
  }, [text, foreign, links])

  return pieces.map((piece, index) => {
    const cardId = piece.kind === 'card' ? links?.cards.get(piece.number) : undefined

    return links && cardId ? (
      <CardLink key={index} text={piece.text} onOpen={() => links.onOpen(cardId)} />
    ) : (
      <Fragment key={index}>{children(piece.text)}</Fragment>
    )
  })
}
