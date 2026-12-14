import type { ComponentType, LazyExoticComponent } from 'react'
import { lazy } from 'react'

import type { ProviderId } from '@shared/providers'
import { PROVIDER_IDS } from '@shared/providers'

import { PROVIDER_ICONS, PROVIDER_LABEL_KEYS } from '../../lib/provider-panels.constants'
import { PROVIDER_VIEW_OF } from '../../state/layout.constants'
import type { ProviderViewId } from '../../state/layout.types'
import type { ViewDescriptor } from './views.types'

/**
 * Панель каждого провайдера - таблица по всем провайдерам (ADR 0093): новый провайдер без своей
 * панели не соберётся. GUI провайдера тяжёлый, поэтому грузится только при первом показе.
 */
const PANELS: Record<ProviderId, LazyExoticComponent<ComponentType>> = {
  // Панель за границей ошибок: упавшая отрисовка - экран «Reload the panel», а не пустота.
  claude: lazy(() =>
    import('../../features/agent-panel/ClaudeCodePanel/ClaudeCodePanel').then((module) => ({
      default: module.ClaudeCodePanel,
    })),
  ),
  // Codex (ADR 0083): та же панель провайдера, свои вкладки, настройки и лимиты.
  codex: lazy(() =>
    import('../../features/agent-panel/CodexPanel/CodexPanel').then((module) => ({
      default: module.CodexPanel,
    })),
  ),
  // Google Antigravity (ADR 0092): `agy acp`, только чат человека (ADR 0094).
  antigravity: lazy(() =>
    import('../../features/agent-panel/AntigravityPanel/AntigravityPanel').then((module) => ({
      default: module.AntigravityPanel,
    })),
  ),
  // Kimi Code (ADR 0092): `kimi acp`.
  kimi: lazy(() =>
    import('../../features/agent-panel/KimiPanel/KimiPanel').then((module) => ({
      default: module.KimiPanel,
    })),
  ),
  // Открытые модели (ADR 0084): OpenCode с моделями из подключений - локальных и облачных.
  opencode: lazy(() =>
    import('../../features/agent-panel/OpenModelsPanel/OpenModelsPanel').then((module) => ({
      default: module.OpenModelsPanel,
    })),
  ),
}

/**
 * GUI провайдеров LLM для правой панели (зона 7) в порядке иконок зоны 3 - порядок провайдеров.
 * Новый провайдер: id в shared/providers.ts, вид в PROVIDER_VIEW_OF, иконка и подпись в
 * provider-panels.constants.ts, панель в PANELS - все таблицы по провайдерам, пропуск не соберётся.
 */
export const PROVIDER_VIEWS: readonly ViewDescriptor<ProviderViewId>[] = PROVIDER_IDS.map((id) => ({
  id: PROVIDER_VIEW_OF[id],
  icon: PROVIDER_ICONS[id],
  labelKey: PROVIDER_LABEL_KEYS[id],
  Component: PANELS[id],
}))
