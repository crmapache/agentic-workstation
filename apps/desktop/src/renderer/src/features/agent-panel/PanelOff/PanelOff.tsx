import { Lock } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { EmptyState } from '@agentic-workstation/ui/EmptyState'

import { PROVIDER_LABEL_KEYS } from '../../../lib/provider-panels.constants'
import { useLayoutStore } from '../../../state/layout.store'
import { usePanelProvider } from '../../../state/panel-provider.context'

/**
 * Панель провайдера в проекте «только проектный харнес» (ADR 0319): без личного слоя он не умеет.
 * Разговоры его целы и вернутся, когда настройку снимут.
 */
export const PanelOff = () => {
  const { t } = useTranslation()
  const provider = usePanelProvider()
  const selectMainView = useLayoutStore((store) => store.showMainView)
  const name = t(PROVIDER_LABEL_KEYS[provider])

  return (
    <EmptyState
      icon={Lock}
      title={t('agentPanel.off.title', { name })}
      description={t('agentPanel.off.text', { name })}
      action={
        <Button variant="ghost" onClick={() => selectMainView('harness')}>
          {t('agentPanel.off.action')}
        </Button>
      }
    />
  )
}
