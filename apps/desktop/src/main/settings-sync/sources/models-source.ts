import type { PanelPrefs, SetupPreset } from '@shared/panel-prefs'
import { MAX_SETUP_PRESETS } from '@shared/panel-prefs'
import type { ProviderId } from '@shared/providers'
import type { ServiceAi } from '@shared/service-ai'

import type { SettingSource, SettingValues, SettingChanges } from '../setting-source'
import { patchOf, fieldsAsValues } from '../setting-source'

type Panel = { prefs: () => PanelPrefs; setPrefs: (patch: unknown) => unknown }

const NEW_CHAT = ['newTabModel', 'newTabEffort', 'newTabMode', 'newTabFast', 'presetCount'] as const
const CALM = ['gaugeVivid'] as const

/** Чего не приняла IDE другой версии (модель, которой здесь нет), не должно держать остальное. */
const applyEach = (panel: Panel, patch: Record<string, unknown>) => {
  for (const [name, value] of Object.entries(patch)) {
    try {
      panel.setPrefs({ [name]: value })
    } catch (error) {
      console.warn(`[settings-sync] ${name} не подошло:`, error)
    }
  }
}

/** Спокойные цвета шкал панели. */
const calmSource = (provider: ProviderId, panel: Panel): SettingSource => {
  const prefix = `look/${provider}/`

  return {
    group: 'look',
    prefix,
    read: () => fieldsAsValues(prefix, panel.prefs(), CALM),
    apply: (changes) => applyEach(panel, patchOf(changes, prefix, CALM)),
  }
}

/** Свои модели, новый чат и пресеты панели. Модель и кнопка пресета - по элементу. */
const chatSource = (provider: ProviderId, panel: Panel): SettingSource => {
  const prefix = `models/${provider}/`
  const own = `${prefix}custom/`
  const preset = `${prefix}preset/`

  const listOf = (changes: SettingChanges): Record<string, unknown> => {
    const { customModels, presets } = panel.prefs()
    const models = new Set(customModels)
    const buttons: (SetupPreset | undefined)[] = [...presets]

    for (const [name, value] of changes) {
      if (name.startsWith(own)) {
        if (value === undefined) models.delete(name.slice(own.length))
        else models.add(name.slice(own.length))
      }
      if (name.startsWith(preset))
        buttons[Number(name.slice(preset.length))] = value as SetupPreset | undefined
    }

    return {
      // Модели - до того, что на них ссылается: пресет с незнакомой моделью не примут.
      ...([...models].join('\n') !== customModels.join('\n') && { customModels: [...models] }),
      ...([...changes.keys()].some((name) => name.startsWith(preset)) && {
        presets: buttons.slice(0, MAX_SETUP_PRESETS).filter(Boolean),
      }),
    }
  }

  return {
    group: 'models',
    prefix,
    read: (): SettingValues => {
      const prefs = panel.prefs()

      return {
        ...fieldsAsValues(prefix, prefs, NEW_CHAT),
        ...Object.fromEntries(prefs.customModels.map((model) => [`${own}${model}`, true])),
        ...Object.fromEntries(prefs.presets.map((one, index) => [`${preset}${index}`, one])),
      }
    },
    apply: (changes) =>
      applyEach(panel, { ...listOf(changes), ...patchOf(changes, prefix, NEW_CHAT) }),
  }
}

export const panelSources = (provider: ProviderId, panel: Panel): SettingSource[] => [
  calmSource(provider, panel),
  chatSource(provider, panel),
]

/** Кто делает служебную работу IDE (Settings → AI). */
export const serviceAiSource = (service: {
  value: () => ServiceAi
  set: (value: unknown) => Promise<unknown>
}): SettingSource => {
  const name = 'models/service'

  return {
    group: 'models',
    prefix: name,
    read: () => ({ [name]: service.value() }),
    apply: async (changes) => {
      const value = changes.get(name)
      if (value !== undefined) await service.set(value)
    },
  }
}
