import { join } from 'node:path'

import { net } from 'electron'

import { PROVIDER_IDS } from '@shared/providers'
import type { ProviderId } from '@shared/providers'
import { SECOND_MS } from '@shared/time-units'

import type { ProviderPanels } from '../provider-panels'
import { antigravityAgent } from '../antigravity/antigravity-agent'
import { broadcast } from '../ipc/broadcast'
import { kimiAgent } from '../kimi/kimi-agent'
import { locateClaudeCli } from '../claude/cli/cli-locator'
import { locateCodexCli } from '../codex/cli/codex-locator'
import { locateOpenCodeCli } from '../opencode/cli/opencode-locator'
import { CLI_SOURCES } from './cli-sources'
import type { FoundCli, FetchText } from './cli-subjects'
import { CliUpdatesService } from './cli-updates-service'

/** Реестр пакетов отвечает за секунды; дольше - сеть легла, спросим в следующий раз. */
const FETCH_TIMEOUT_MS = 15 * SECOND_MS

/** Текст ответа источника версии или null: сеть, код ответа не 2xx, время вышло. */
const fetchText: FetchText = async (url) => {
  try {
    const response = await net.fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) })

    return response.ok ? await response.text() : null
  } catch {
    return null
  }
}

/**
 * Как найти CLI каждого провайдера - тем же поиском, что у его панели (путь, названный руками у
 * Claude Code, папки установщиков Kimi и Antigravity). Таблицей по всем провайдерам (ADR 0093):
 * новый без строки не соберётся.
 */
const locators = (
  panels: ProviderPanels,
  userData: string,
): Record<ProviderId, () => Promise<FoundCli | null>> => ({
  claude: () => locateClaudeCli(panels.claude.settings.prefs.cliPath),
  codex: () => locateCodexCli(),
  antigravity: antigravityAgent(join(userData, 'antigravity')).locate,
  kimi: kimiAgent(join(userData, 'kimi')).locate,
  opencode: () => locateOpenCodeCli(),
})

/**
 * Новые версии CLI провайдеров (ADR 0251): сервис, проверки по расписанию и событие окну. Источник
 * версии и команда установщика - по способу установки (cli-sources.ts).
 */
export const startCliUpdates = (panels: ProviderPanels, userData: string): CliUpdatesService => {
  const locate = locators(panels, userData)
  const service = new CliUpdatesService(
    PROVIDER_IDS.map((provider) => ({
      provider,
      locate: locate[provider],
      sourceFor: CLI_SOURCES[provider],
    })),
    { fetchText, onChange: (updates) => broadcast('cliUpdates:changed', updates) },
  )

  service.start()

  return service
}
