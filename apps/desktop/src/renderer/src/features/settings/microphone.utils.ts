import type { TFunction } from 'i18next'

import type { VoiceMicrophone } from '@shared/voice'

import type { ChoiceOption } from '@agentic-workstation/ui/ChoiceField.types'
import type { MicDevice } from '@agentic-workstation/voice-audio/mic-devices'
import { pickMicrophone } from '@agentic-workstation/voice-audio/mic-devices'

/** Значение пункта «системный микрофон» в выборе: настоящий id входа пустым не бывает. */
export const SYSTEM_MICROPHONE = ''

/** Имя входа для человека: до доступа к микрофону Chromium имени не даёт - «Microphone 2». */
const nameOf = (t: TFunction, device: MicDevice, index: number): string =>
  device.label || t('settings.voice.microphoneUnnamed', { number: index + 1 })

/**
 * Какой пункт отмечен (ADR 0154): выбранный вход, найденный по id или имени; не подключённый -
 * его собственный пункт; выбора нет - системный.
 */
export const chosenMicrophoneValue = (
  saved: VoiceMicrophone | null,
  devices: readonly MicDevice[],
): string => (saved ? (pickMicrophone(saved, devices) ?? saved.id) : SYSTEM_MICROPHONE)

/**
 * Пункты выбора: системный, микрофоны окна и выбранный, если его сейчас нет, - с пометкой: выбор
 * не пропадает молча, а звонок пока слушает системный.
 */
export const microphoneChoices = (
  t: TFunction,
  devices: readonly MicDevice[],
  saved: VoiceMicrophone | null,
): ChoiceOption[] => {
  const options: ChoiceOption[] = [
    { value: SYSTEM_MICROPHONE, label: t('settings.voice.microphoneSystem') },
    ...devices.map((device, index) => ({ value: device.id, label: nameOf(t, device, index) })),
  ]

  if (saved && pickMicrophone(saved, devices) === null) {
    options.push({
      value: saved.id,
      label: saved.label || t('settings.voice.microphone'),
      description: t('settings.voice.microphoneAway'),
    })
  }

  return options
}

/** Что сохранить по пункту: системный - null, вход окна - id и имя, не подключённый - как был. */
export const microphoneOf = (
  value: string,
  devices: readonly MicDevice[],
  saved: VoiceMicrophone | null,
): VoiceMicrophone | null => {
  if (value === SYSTEM_MICROPHONE) return null

  const device = devices.find((one) => one.id === value)

  if (device) return { id: device.id, label: device.label }

  return saved?.id === value ? saved : null
}
