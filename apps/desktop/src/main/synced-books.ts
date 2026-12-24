import type { BrowserWindow } from 'electron'

import type { BigItem, AccountOutcome } from '@shared/account'
import type { ProviderId } from '@shared/providers'

import { freeUp, bigItems } from './account-space'
import { startArtifacts } from './artifacts/artifact-setup'
import type { ArtifactsRuntime } from './artifacts/artifact-setup'
import { pageAuthor, guestWordsItem, readWordsItems } from './artifacts/artifact-wiring'
import type { ClaudeService } from './claude/claude-service'
import type { CloudRuntime } from './cloud/cloud-setup'
import { startCloud } from './cloud/cloud-setup'
import type { ConnectorsService } from './connectors/connectors-service'
import type { IdePrefsService } from './ide-prefs/ide-prefs-service'
import type { InboxService } from './inbox/inbox-service'
import type { ScenarioProvider } from './providers/scenario-provider'
import type { ScenarioService } from './scenarios/scenario-service'
import type { SecretsRuntime } from './secrets/secrets-setup'
import { startSecrets } from './secrets/secrets-setup'
import type { ServiceAiService } from './service-ai/service-ai-service'
import { startSettingsSync } from './settings-sync/settings-sync-setup'
import type { SettingsRuntime } from './settings-sync/settings-sync-setup'
import type { TrackerRuntime } from './tracker/tracker-setup'
import { startTracker } from './tracker/tracker-setup'
import { ProjectPlaces } from './workspace/project-places'
import type { WorkspaceService } from './workspace/workspace-service'

export type SyncedBooks = {
  secrets: SecretsRuntime
  tracker: TrackerRuntime
  artifacts: ArtifactsRuntime
  /** Настройки между компьютерами (ADR 0280). */
  settings: SettingsRuntime
  /** Крупное в аккаунте и удаление навсегда ради места (ADR 0277). */
  bigItems: () => BigItem[]
  freeUp: (ids: readonly string[]) => Promise<AccountOutcome>
  /** Выход: сбой одной книги не мешает закрыть остальные. */
  shutdown: (warn: (error: unknown) => void) => Promise<void>
  cloud: CloudRuntime
  /** Уведомления поднялись: хранилище просит вписать значения, артефакты говорят о словах гостей. */
  connectInbox: (inbox: InboxService) => void
}

/**
 * Книги одного облачного аккаунта (ADR 0168, 0208, 0278): трекер, хранилище секретов и артефакты. Они
 * поднимаются вместе и раньше облака: оно синхронизирует их одним заходом.
 */
export const startSyncedBooks = async (setup: {
  dataDir: string
  workspace: WorkspaceService
  connectors: ConnectorsService
  scenarios: ScenarioService
  idePrefs: IdePrefsService
  claude: ClaudeService
  serviceAi: ServiceAiService
  runners: ReadonlyMap<ProviderId, ScenarioProvider>
  getWindow: () => BrowserWindow | null
}): Promise<SyncedBooks> => {
  const later: { inbox: InboxService | null } = { inbox: null }
  // Чей проект, хранилище и артефакты узнают одинаково: память на origin у них одна.
  const places = new ProjectPlaces(
    () => setup.workspace.getState().projects.find((project) => project.home)?.rootPath ?? '',
  )
  const secrets = await startSecrets({ ...setup, places, link: setup.connectors.secrets })
  const tracker = await startTracker(setup)
  const artifacts = await startArtifacts({
    dataDir: setup.dataDir,
    workspace: setup.workspace,
    places,
    ask: pageAuthor(setup),
    authorName: () => setup.idePrefs.value.authorName,
    onGuestWords: (words, projectPath) => later.inbox?.post(guestWordsItem(words, projectPath)),
    onFresh: (ids) => {
      const read = readWordsItems(later.inbox?.all() ?? [], ids)

      if (read.length > 0) later.inbox?.dismiss(read)
    },
  })
  const settings = await startSettingsSync(setup.dataDir)
  const cloud = await startCloud({
    ...setup,
    books: [tracker.book, secrets.book, artifacts.book, settings.book],
    watcher: {
      ...tracker.watcher,
      synced: (startedAt) => {
        tracker.watcher.synced(startedAt)
        artifacts.synced(startedAt)
        settings.sync.synced()
      },
      stale: () => {
        tracker.watcher.stale()
        artifacts.stale()
      },
    },
    onPages: (revision) => artifacts.guestsWrote(revision),
    onMember: (account) => settings.sync.setAccount(account),
    own: {
      tracker,
      secrets: secrets.book,
      artifacts: { count: () => artifacts.service.rows().length },
      gatherFiles: async () => (await tracker.gatherFiles()) + (await artifacts.gatherFiles()),
    },
  })

  // Файлы комментариев трекера идут через тот же аккаунт облака частями (ADR 0236).
  tracker.connectFiles(() => cloud.cloud.files())

  const owners = { tracker: tracker.book, artifacts: artifacts.service }

  return {
    secrets,
    tracker,
    artifacts,
    settings,
    cloud,
    connectInbox: (inbox) => {
      later.inbox = inbox
      secrets.connectInbox(inbox)
      // Страницы - после уведомлений: слова гостей, пришедшие раньше, ждут этой минуты.
      artifacts.connect({
        files: () => cloud.cloud.files(),
        pages: () => cloud.cloud.pages(),
        hasEmail: () => cloud.account.state().step.kind === 'signedIn',
      })
    },
    bigItems: () => bigItems(owners),
    freeUp: async (ids) => {
      freeUp(owners, ids)
      // Место свободно, когда это сказал сервер: дождаться уборки и спросить его.
      await Promise.all([tracker.purgeFiles(), artifacts.purge()]).catch((error: unknown) =>
        console.warn('[account] удалённое не убралось:', error),
      )

      return cloud.account.refresh()
    },
    shutdown: async (warn) => {
      // Запуск в срок - до облака, облако - до книг: его последний заход ещё пишет в них.
      await tracker.stopAutoRuns().catch(warn)
      await settings.sync.close().catch(warn)
      await cloud.shutdown().catch(warn)
      await tracker.shutdown().catch(warn)
      await secrets.shutdown().catch(warn)
      await artifacts.shutdown().catch(warn)
      await settings.book.flush().catch(warn)
    },
  }
}
