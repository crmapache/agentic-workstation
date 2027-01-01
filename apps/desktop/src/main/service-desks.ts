import type { ProviderId } from '@shared/providers'

import { startAttachments } from './attachments/attachment-setup'
import type { AttachmentsRuntime } from './attachments/attachment-setup'
import type { ConnectorsService } from './connectors/connectors-service'
import type { HarnessService } from './harness/harness-service'
import { startHarness } from './harness/harness-setup'
import type { IdePrefsService } from './ide-prefs/ide-prefs-service'
import type { ProjectHarnessParts } from './project-harness/harness-desk'
import { askProviderOf } from './providers/ask-provider'
import type { ScenarioProvider } from './providers/scenario-provider'
import type { ServiceAiService } from './service-ai/service-ai-service'
import type { PanelRegistry } from './agents/panel/panel-registry'
import { CommitPushDesk } from './git/commit-push/commit-push'

/** Работы IDE, которые зовут модель разовым вопросом, - с общим путём вопроса. */
export type ServiceDesks = {
  commitPush: CommitPushDesk
  harness: HarnessService
  attachments: AttachmentsRuntime
}

/**
 * Работы поверх разового вопроса провайдеру (`askProviderOf`): сообщение кнопки Commit and push
 * - цепочкой из Settings → Git (ADR 0099), карточки харнесса - служебным ИИ из Settings → AI
 * (ADR 0185), проверка файлов, которые ИИ прикладывает людям, - им же (ADR 0302). Отдельно от запуска возможностей IDE: там держится лимит строк.
 */
export const startServiceDesks = async (setup: {
  runners: ReadonlyMap<ProviderId, ScenarioProvider>
  idePrefs: IdePrefsService
  serviceAi: ServiceAiService
  connectors: ConnectorsService
  panels: PanelRegistry
  projectHarness: ProjectHarnessParts
  dataDir: string
}): Promise<ServiceDesks> => {
  const ask = askProviderOf(setup.runners)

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
      desk: setup.projectHarness.desk,
    }),
    // До сценариев и заданий: прогон, поднятый сразу, уже может прикладывать файлы.
    attachments: await startAttachments({ ...setup, ask }),
  }
}
