import type { VoiceSettings } from '@shared/voice'

import type { CallEarsOptions } from './call-ears'
import type { CallMouthOptions } from './call-mouth'
import type { VoiceCallOptions } from './voice-call'

/** Линия звонка: ключ Deepgram, как до него дозвониться, часы и конечная точка. */
type Line = Pick<VoiceCallOptions, 'key' | 'dial' | 'timer' | 'now' | 'endpoint'>

type MouthLine = Pick<
  CallMouthOptions,
  'key' | 'region' | 'speed' | 'voices' | 'dial' | 'timer' | 'endpoint'
>

type EarsLine = Pick<
  CallEarsOptions,
  'key' | 'region' | 'mode' | 'hints' | 'bargeIn' | 'dial' | 'timer' | 'now'
>

/** Что рот звонка берёт у линии и настроек: регион Deepgram, скорость и голоса. */
export const mouthLine = (line: Line, settings: VoiceSettings): MouthLine => ({
  key: line.key,
  region: settings.region,
  speed: settings.speed,
  voices: settings.voices,
  dial: line.dial,
  timer: line.timer,
  endpoint: line.endpoint,
})

/**
 * Что уши звонка берут у линии и настроек: регион, режим языка, языки человека - подсказки
 * распознаванию при любом режиме (ADR 0151) - и насколько легко перебить.
 */
export const earsLine = (line: Line, settings: VoiceSettings): EarsLine => ({
  key: line.key,
  region: settings.region,
  mode: settings.languageMode,
  hints: settings.expected,
  bargeIn: settings.bargeIn,
  dial: line.dial,
  timer: line.timer,
  now: line.now,
})
