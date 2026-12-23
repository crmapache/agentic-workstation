import { useState } from 'react'

import type { ArtifactCard, ArtifactAccess, ArtifactShareOutcome } from '@shared/artifacts'

import { useAccountState } from '../../../state/account.queries'
import { artifactActions } from '../../../state/artifacts.queries'

type Refusal = Extract<ArtifactShareOutcome, { ok: false }>['code']

/**
 * Доступ к странице. Пока сервер принимает её, выбранное видно сразу, но погашено: ссылка
 * появляется, только когда страница по ней и правда открывается.
 */
export const useShare = (card: ArtifactCard) => {
  const { data: account } = useAccountState()
  const [pending, setPending] = useState<ArtifactAccess | null>(null)
  const [refusal, setRefusal] = useState<Refusal | null>(null)

  const share = async (access: ArtifactAccess, guests: boolean) => {
    setPending(access)
    setRefusal(null)

    try {
      const outcome = await artifactActions.share(card.id, access, guests)

      if (!outcome.ok) setRefusal(outcome.code)
    } catch {
      setRefusal('offline')
    } finally {
      setPending(null)
    }
  }

  return {
    access: pending ?? card.access,
    isPending: pending !== null,
    refusal,
    isSignedIn: account?.step.kind === 'signedIn',
    setAccess: (access: ArtifactAccess) => void share(access, card.guests),
    setGuests: (guests: boolean) => void share('public', guests),
  }
}
