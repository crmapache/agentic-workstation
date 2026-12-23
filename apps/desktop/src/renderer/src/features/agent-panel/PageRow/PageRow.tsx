import { Suspense } from 'react'

import { useArtifactCard } from '../../../state/artifact-card.context'
import type { PageRowProps } from './PageRow.types'

/**
 * Страница, которую агент сделал в разговоре (ADR 0278). Саму карточку рисует раздел Artifacts: лента
 * его не видит и берёт её из контекста окна.
 */
export const PageRow = ({ artifactId }: PageRowProps) => {
  const slot = useArtifactCard()

  return (
    slot && (
      <Suspense fallback={null}>
        <slot.Card id={artifactId} />
      </Suspense>
    )
  )
}
