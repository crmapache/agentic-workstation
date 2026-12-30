import type { ReactNode } from 'react'
import { useMemo } from 'react'

import { useRouter } from '../../../../lib/router.store'
import { useCardNumbers } from '../../../../state/planning.queries'
import { CardLinksContext } from '../../../../shell/CardText/CardText.context'

/**
 * Номера карточек трекера внутри разговора - ссылками (ADR 0313): «#702» в ответе, в своём сообщении и
 * в плане открывает карточку с доски проекта разговора. projectKey пуст, пока разговор не приехал.
 */
export const CardLinksScope = ({
  agentId,
  projectKey,
  children,
}: {
  agentId: string
  projectKey: string
  children: ReactNode
}) => {
  const navigate = useRouter((state) => state.navigate)
  const { data: cards } = useCardNumbers(agentId, projectKey)
  const links = useMemo(
    () =>
      cards
        ? {
            cards,
            onOpen: (cardId: string) => navigate({ name: 'card', agentId, projectKey, cardId }),
          }
        : null,
    [cards, navigate, agentId, projectKey],
  )

  return <CardLinksContext value={links}>{children}</CardLinksContext>
}
