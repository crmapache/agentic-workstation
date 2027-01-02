import { useAccountSync } from '../../state/account.queries'
import { useArtifactsSync } from '../../state/artifacts.queries'
import { useAttachmentEvents } from '../../state/attachments.queries'
import { useCalendarSync } from '../../state/calendar.queries'
import { useCloudSync } from '../../state/cloud.queries'
import { useComputerReturnSync } from '../../state/computer-return.hooks'
import { useComputerWaitSync } from '../../state/computer-wait.queries'
import { useConnectorsSync } from '../../state/connectors.queries'
import { useGitChangesSync } from '../../state/git-changes.queries'
import { useGitStatusSync } from '../../state/git-status.queries'
import { useIdePrefsSync } from '../../state/ide-prefs.queries'
import { useInboxSync } from '../../state/inbox.queries'
import { useMemorySaverSync } from '../../state/memory-saver.queries'
import { useProjectOnlySync } from '../../state/project-harness.queries'
import { useProvidersSync } from '../../state/providers.queries'
import { useRecordingsSync } from '../../state/recordings.queries'
import { useScenariosSync } from '../../state/scenarios.queries'
import { useServiceAiSync } from '../../state/service-ai.queries'
import { useSettingsSyncEvents } from '../../state/settings-sync.queries'
import { useSharingSync } from '../../state/sharing.queries'
import { useSoundsSync } from '../../state/sounds.queries'
import { useStatisticsSync } from '../../state/statistics.queries'
import { useTasksSync } from '../../state/tasks.queries'
import { useTrackerSync } from '../../state/tracker.queries'
import { useUpdateStatusSync } from '../../state/updates.queries'
import { useVoiceSync } from '../../state/voice.queries'
import { useWorkspaceSync } from '../../state/workspace.queries'
import { useAsideSync } from '../../features/agent-panel/aside.queries'
import { useCliUpdatesSync } from '../../features/agent-panel/cli-update.queries'
import { useConnectionsSync } from '../../features/agent-panel/connections.queries'
import { usePanelsSync } from '../../features/agent-panel/panel.queries'
import { useClaudeSearchSync } from '../../features/agent-panel/search.queries'
import { useEditorSync } from '../../features/editor/editor-sync.hooks'
import { useLocalHistorySync } from '../../features/editor/local-history.queries'
import { useFavoritesSync } from '../../features/file-tree/favorites.queries'
import { useDirectorySync } from '../../features/file-tree/file-tree.queries'
import { useGitHeadSync, useGitLineStatsSync } from '../../features/git/git.queries'
import { useHarnessSync } from '../../features/harness/harness.queries'
import { useRemoteSync } from '../../features/remote/remote.queries'
import { useTerminalSync } from '../../features/terminal/terminal.queries'
import { useTrackerRevealSync } from '../../features/tracker/tracker-reveal.hooks'
import { useTrackerSortedSync } from '../../features/tracker/tracker-sort.hooks'
import { useSecretsSync } from '../../features/vault/vault.queries'

/**
 * Подписки на события главного процесса - по одной на всё окно. Отдельный
 * компонент, потому что подпискам нужен кэш React Query, а он есть только внутри
 * провайдера.
 */
export const MainProcessSync = () => {
  useWorkspaceSync()
  useUpdateStatusSync()
  usePanelsSync()
  useCliUpdatesSync()
  useAsideSync()
  useClaudeSearchSync()
  useDirectorySync()
  useFavoritesSync()
  useGitStatusSync()
  useGitChangesSync()
  useGitHeadSync()
  useGitLineStatsSync()
  useEditorSync()
  useLocalHistorySync()
  useConnectorsSync()
  useTerminalSync()
  useRecordingsSync()
  useScenariosSync()
  useRemoteSync()
  useSharingSync()
  useStatisticsSync()
  useSoundsSync()
  useMemorySaverSync()
  useServiceAiSync()
  useVoiceSync()
  useIdePrefsSync()
  useProvidersSync()
  useProjectOnlySync()
  useTasksSync()
  useInboxSync()
  useTrackerSync()
  useTrackerRevealSync()
  useTrackerSortedSync()
  useAccountSync()
  useCloudSync()
  useArtifactsSync()
  useSettingsSyncEvents()
  useAttachmentEvents()
  useCalendarSync()
  useHarnessSync()
  useConnectionsSync()
  useComputerReturnSync()
  useComputerWaitSync()
  useSecretsSync()

  return null
}
