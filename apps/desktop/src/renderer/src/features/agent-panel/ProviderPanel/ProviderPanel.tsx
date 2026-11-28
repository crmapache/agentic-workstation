import { I18nextProvider } from 'react-i18next'

import { PanelFrame } from '../PanelFrame/PanelFrame'
import { providerI18n } from '../../../lib/provider-i18n'
import { PanelProviderContext } from '../../../state/panel-provider.context'
import type { ProviderPanelProps } from './ProviderPanel.types'

/**
 * Правая панель провайдера (ADR 0083): общая панель, которой сказано, чей она. Запросы, кэш,
 * события и слова (lib/provider-i18n.ts) внутри - этого провайдера; чего он не умеет, панель не
 * показывает (state.capabilities).
 */
export const ProviderPanel = ({ provider, onReload }: ProviderPanelProps) => (
  <PanelProviderContext.Provider value={provider}>
    <I18nextProvider i18n={providerI18n(provider)}>
      <PanelFrame onReload={onReload} />
    </I18nextProvider>
  </PanelProviderContext.Provider>
)
