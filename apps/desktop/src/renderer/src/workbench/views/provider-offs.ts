import { useTranslation } from 'react-i18next'

import { holdsProjectHarness } from '@shared/project-harness'
import { PROVIDER_IDS } from '@shared/providers'

import { PROVIDER_LABEL_KEYS } from '../../lib/provider-panels.constants'
import { PROVIDER_VIEW_OF } from '../../state/layout.constants'
import type { ProviderViewId } from '../../state/layout.types'
import { useIsProjectOnly } from '../../state/project-harness.queries'

/**
 * Провайдеры, выключенные в открытом проекте (ADR 0319), - причиной для подсказки их кнопки: он
 * работает только со своим харнесом, а они без личного слоя не умеют.
 */
export const useProviderOffs = (): Partial<Record<ProviderViewId, string>> => {
  const { t } = useTranslation()
  const isProjectOnly = useIsProjectOnly()

  return isProjectOnly
    ? Object.fromEntries(
        PROVIDER_IDS.filter((id) => !holdsProjectHarness(id)).map((id) => [
          PROVIDER_VIEW_OF[id],
          t('agentPanel.off.hint', { name: t(PROVIDER_LABEL_KEYS[id]) }),
        ]),
      )
    : {}
}
