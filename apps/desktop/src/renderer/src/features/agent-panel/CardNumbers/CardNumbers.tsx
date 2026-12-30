import { use, useMemo } from 'react'

import { splitCardNumbers } from '@agentic-workstation/feed-rules/card-numbers'

import { CardLink } from '../CardLink/CardLink'
import { RevealText } from '../RevealText/RevealText'
import { useCardNumbers } from '../../../state/tracker.queries'
import { useActiveProject } from '../../../state/workspace.queries'
import { ForeignNumbersContext } from './CardNumbers.context'
import type { CardNumbersProps } from './CardNumbers.types'

/**
 * Кусок текста чата, где есть «#702»: номер карточки с доски этого проекта - ссылкой, остальное - как
 * было (ADR 0313). Что номер не карточка, а пул-реквест, говорит сообщение целиком
 * (ForeignNumbersContext). Ставит его LinkedText и только там, где номер есть: доску спрашивает каждый
 * такой кусок.
 */
export const CardNumbers = ({ text }: CardNumbersProps) => {
  const foreign = use(ForeignNumbersContext)
  const { data: cards } = useCardNumbers(useActiveProject())
  const pieces = useMemo(() => {
    const skipped = new Set(foreign?.split(' ').map(Number))

    return splitCardNumbers(
      text,
      (number) => foreign !== null && !skipped.has(number) && cards?.has(number) === true,
    )
  }, [text, foreign, cards])

  return pieces.map((piece, index) => {
    const card = piece.kind === 'card' ? cards?.get(piece.number) : undefined
    const words = <RevealText key={index}>{piece.text}</RevealText>

    return card ? (
      <CardLink key={index} card={card}>
        {words}
      </CardLink>
    ) : (
      words
    )
  })
}
