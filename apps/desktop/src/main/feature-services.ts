import type { IdeFeatures } from './ide-features.types'

/**
 * Службы возможностей IDE, которые нужны каналам окна (register-handlers.ts), - под их именами
 * там. Отдельно от запуска: список растёт с каждой возможностью, а index.ts держит лимит строк.
 */
export const featureServices = (features: IdeFeatures) => ({
  idePrefs: features.idePrefs,
  commitPush: features.commitPush,
  scenarios: features.scenarios,
  stats: features.statistics.stats,
  remote: features.remote,
  tasks: features.tasks,
  taskWritings: features.taskWritings,
  inbox: features.inbox,
  definitions: features.definitions,
  memorySaver: features.memorySaver,
  tracker: features.tracker,
  cloud: features.synced.cloud,
  voice: features.voice,
  calendar: features.calendar,
  secrets: features.synced.secrets,
  harness: features.harness,
  projectHarness: features.projectHarness,
  artifacts: features.synced.artifacts,
  settingsSync: features.synced.settings,
  space: features.synced,
  attachments: features.attachments,
  live: features.live,
})
