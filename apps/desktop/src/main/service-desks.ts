import type { ProviderId } from '@shared/providers'

import type { ClaudeService } from './claude/claude-service'
import type { ConnectorsService } from './connectors/connectors-service'
import type { HarnessService } from './harness/harness-service'
import { startHarness } from './harness/harness-setup'
import type { IdePrefsService } from './ide-prefs/ide-prefs-service'
import { askProviderOf } from './providers/ask-provider'
import type { ScenarioProvider } from './providers/scenario-provider'
import type { ServiceAiService } from './service-ai/service-ai-service'
import { CommitPushDesk } from './git/commit-push/commit-push'

/** Работы IDE, которые зовут модель разовым вопросом, - с общим путём вопроса. */
export type ServiceDesks = { commitPush: CommitPushDesk; harness: HarnessService }

/**
 * Работы поверх разового вопроса провайдеру (`askProviderOf`): сообщение кнопки Commit and push
 * - цепочкой из Settings → Git (ADR 0099), карточки харнесса - служебным ИИ из Settings → AI
 * (ADR 0185). Отдельно от запуска возможностей IDE: там держится лимит строк.
 */
export const startServiceDesks = async (setup: {
  claude: ClaudeService
  runners: ReadonlyMap<ProviderId, ScenarioProvider>
  idePrefs: IdePrefsService
  serviceAi: ServiceAiService
  connectors: Pick<ConnectorsService, 'getState'>
  dataDir: string
}): Promise<ServiceDesks> => {
  const ask = askProviderOf(setup.claude, setup.runners)

  return {
    commitPush: new CommitPushDesk({
      ask,
      chain: () => setup.idePrefs.value.commitAi,
      dataDir: setup.dataDir,
    }),
    harness: await startHarness({
      dataDir: setup.dataDir,
      ask,
      serviceAi: setup.serviceAi,
      connectors: () => setup.connectors.getState().connectors,
    }),
  }
}
