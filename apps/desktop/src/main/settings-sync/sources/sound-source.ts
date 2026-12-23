import type { SoundPrefs } from '@shared/sounds'
import { SOUND_EVENTS } from '@shared/sounds'
import type { VoiceSettings } from '@shared/voice'
import { VOICE_LANGUAGES } from '@shared/voice'

import type { SettingValue, SettingSource } from '../setting-source'
import { patchOf, fieldsAsValues } from '../setting-source'

type Owner<T> = { value: () => T; set: (value: T) => Promise<unknown> }

/** Поводы и громкости. «Все звуки выключены» - про эту комнату и этот час, поэтому не едет. */
export const soundsSource = (sounds: Owner<SoundPrefs>): SettingSource => {
  const prefix = 'sound/events/'

  return {
    group: 'sound',
    prefix,
    read: () => {
      const { muted, volumes } = sounds.value()

      return Object.fromEntries(
        SOUND_EVENTS.map((event) => [
          `${prefix}${event}`,
          { muted: muted.includes(event), volume: volumes[event] ?? null },
        ]),
      )
    },
    apply: async (changes) => {
      const { muteAll, muted, volumes } = sounds.value()
      const next = { muteAll, muted: new Set(muted), volumes: { ...volumes } }

      for (const event of SOUND_EVENTS) {
        const value = changes.get(`${prefix}${event}`) as
          { muted?: unknown; volume?: unknown } | null | undefined
        if (!value) continue

        if (value.muted === true) next.muted.add(event)
        else next.muted.delete(event)
        if (typeof value.volume === 'number') next.volumes[event] = value.volume
        else delete next.volumes[event]
      }
      await sounds.set({ ...next, muted: [...next.muted] })
    },
  }
}

const VOICE_FIELDS = [
  'languageMode',
  'expected',
  'speed',
  'bargeIn',
  'permissionMode',
  'provider',
  'region',
  'stillHere',
] as const satisfies readonly (keyof VoiceSettings)[]

/** Голос: языки, голоса и скорость. Микрофон, ключ и включён ли режим - у каждого компьютера свои. */
export const voiceSource = (voice: Owner<VoiceSettings>): SettingSource => {
  const prefix = 'sound/voice/'
  const voiceName = (language: string) => `${prefix}of-${language}`

  return {
    group: 'sound',
    prefix,
    read: () => ({
      ...fieldsAsValues(prefix, voice.value(), VOICE_FIELDS),
      ...Object.fromEntries(
        VOICE_LANGUAGES.map((language) => [voiceName(language), voice.value().voices[language]]),
      ),
    }),
    apply: async (changes) => {
      const current = voice.value()
      const picked: Record<string, SettingValue> = {}

      for (const language of VOICE_LANGUAGES) {
        const value = changes.get(voiceName(language))
        if (value !== undefined) picked[language] = value
      }
      await voice.set({
        ...current,
        ...patchOf(changes, prefix, VOICE_FIELDS),
        voices: { ...current.voices, ...picked },
      })
    },
  }
}
