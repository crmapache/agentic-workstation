import { join } from 'node:path'

import type { AgentPanelState } from '@shared/conversation'
import { PROVIDER_IDS } from '@shared/providers'
import type { ProviderId } from '@shared/providers'
import type { WindowLookPatch } from '@shared/settings-sync'

import type { CalendarRuntime } from '../calendar/calendar-setup'
import { RecordBook } from '../cloud/record-book'
import type { StoredBook } from '../cloud/record-book'
import type { FavoritesService } from '../favorites/favorites-service'
import { gitRepo } from '../git/git-origin'
import type { IdePrefsService } from '../ide-prefs/ide-prefs-service'
import { broadcast } from '../ipc/broadcast'
import type { ServiceAiService } from '../service-ai/service-ai-service'
import type { SoundsService } from '../sounds/sounds-service'
import { JsonFile } from '../storage/json-file'
import type { VoiceRuntime } from '../voice/voice-setup'
import type { WorkspaceService } from '../workspace/workspace-service'
import type { PanelRegistry } from '../agents/panel/panel-registry'
import type { StoredSettingsSync } from './settings-agreement'
import { SETTING_KINDS } from './settings-book'
import type { SettingKind, SettingsBook } from './settings-book'
import { SettingsSync } from './settings-sync'
import { calendarSources } from './sources/calendar-source'
import { idePrefsSources, WindowLookSource } from './sources/look-source'
import { panelSources, serviceAiSource } from './sources/models-source'
import { cloneUrl, ProjectSources } from './sources/projects-source'
import { voiceSource, soundsSource } from './sources/sound-source'

export type SettingsRuntime = {
  book: SettingsBook
  sync: SettingsSync
  /** Вид окна: размер текста и кнопки полос живут в нём самом. */
  look: WindowLookSource
}

/** Настройки между компьютерами аккаунта (ADR 0280): книга облака и чем кончилась прошлая сверка. */
export const startSettingsSync = async (dataDir: string): Promise<SettingsRuntime> => {
  const book = await RecordBook.load<SettingKind>({
    file: new JsonFile<StoredBook<SettingKind>>(join(dataDir, 'settings-book.json'), {
      mode: 0o600,
    }),
    kinds: SETTING_KINDS,
    label: 'settings',
    leavesWithAccount: true,
  })
  const sync = await SettingsSync.load({
    book,
    file: new JsonFile<StoredSettingsSync>(join(dataDir, 'settings-sync.json'), { mode: 0o600 }),
    onState: (state) => broadcast('settingsSync:changed', state),
  })
  const look = new WindowLookSource((patch: WindowLookPatch) =>
    broadcast('settingsSync:look', patch),
  )

  return { book, sync, look }
}

/**
 * Службы IDE подключаются к синхронизации, когда поднялись все. Каждая правка - откуда бы она ни пришла
 * (окно, телефон, агент) - будит сверку: решает она, а не тот, кто правил.
 */
export const connectSettings = (
  { sync, look }: SettingsRuntime,
  ide: {
    idePrefs: IdePrefsService
    serviceAi: ServiceAiService
    sounds: SoundsService
    voice: VoiceRuntime
    panels: PanelRegistry
    calendar: CalendarRuntime
    favorites: FavoritesService
    workspace: WorkspaceService
  },
) => {
  const { idePrefs, serviceAi, sounds, voice, panels, calendar, favorites, workspace } = ide
  const touch = () => sync.touch()
  const projects = new ProjectSources({
    workspace: () => workspace.getState(),
    repoOf: async (rootPath) => {
      const repo = await gitRepo(rootPath)

      return repo && { key: repo.key, url: cloneUrl(repo.url) }
    },
    favorites: {
      all: (rootPath) => favorites.all(rootPath),
      set: (rootPath, paths, favorite) => favorites.set(rootPath, paths, favorite),
      changed: (rootPath) => void tellFavorites(rootPath),
    },
  })
  const tellFavorites = async (rootPath: string) => {
    const project = workspace.getState().projects.find((one) => one.rootPath === rootPath)

    if (project)
      broadcast('favorites:changed', {
        projectId: project.id,
        favorites: await favorites.list(rootPath),
      })
  }

  for (const service of [idePrefs, serviceAi, sounds, favorites]) service.onChanged = touch

  // Голос, календарь и панели говорят о каждой мелочи - звонке, чтении источника, шаге модели: будит
  // только правка самих настроек.
  const wakeOn = <T>(read: () => T) => {
    let seen = read()

    return () => {
      const next = read()
      if (next !== seen) touch()
      seen = next
    }
  }
  const voiceEdited = wakeOn(() => voice.store.settings)
  const toldVoice = voice.changed
  voice.changed = () => {
    toldVoice()
    voiceEdited()
  }
  calendar.onChanged(wakeOn(() => calendar.service.settings))
  calendar.onChanged(wakeOn(() => calendar.service.sources))
  const prefsOf = new Map<ProviderId, AgentPanelState['prefs']>()

  sync.connect({
    sources: [
      look,
      ...idePrefsSources({ value: () => idePrefs.value, set: (patch) => idePrefs.set(patch) }),
      soundsSource({ value: () => sounds.prefs, set: (prefs) => sounds.set(prefs) }),
      voiceSource({
        value: () => voice.store.settings,
        set: (settings) => voice.service.setSettings(settings),
      }),
      ...PROVIDER_IDS.flatMap((id) =>
        panelSources(id, {
          prefs: () => panels.get(id).getState().prefs,
          setPrefs: (patch) => panels.get(id).setPrefs(patch),
        }),
      ),
      serviceAiSource({ value: () => serviceAi.value, set: (value) => serviceAi.set(value) }),
      ...projects.sources(),
      ...calendarSources({
        sources: () => calendar.service.sources,
        settings: () => calendar.service.settings,
        setSettings: (patch) => calendar.service.setSettings(patch),
        adopt: (source) => calendar.service.adopt(source),
        hidden: () => calendar.service.hidden,
        drop: (ids) => calendar.service.drop(ids),
      }),
    ],
    prepare: () => projects.refresh(),
    elsewhere: (values) => projects.elsewhere(values),
  })

  return {
    panelChanged: (provider: ProviderId, { prefs }: AgentPanelState) => {
      if (prefsOf.get(provider) !== prefs) touch()
      prefsOf.set(provider, prefs)
    },
    projectsChanged: () => {
      projects.stale()
      touch()
    },
  }
}
