import { useState, useEffect, useCallback } from 'react'

import type { VoiceMicrophone } from '@shared/voice'

import type { MicDevice } from '@agentic-workstation/voice-audio/mic-devices'
import {
  inputsOf,
  listDevices,
  pickMicrophone,
  listMicrophones,
} from '@agentic-workstation/voice-audio/mic-devices'
import type { MicLevel } from '@agentic-workstation/voice-audio/mic-level'
import { startMicLevel } from '@agentic-workstation/voice-audio/mic-level'

/** Список тот же - состояние не трогаем: новая ссылка сбрасывала бы открытое меню выбора. */
const sameDevices = (current: readonly MicDevice[], next: readonly MicDevice[]): boolean =>
  current.length === next.length &&
  current.every(
    (device, index) => device.id === next[index]?.id && device.label === next[index]?.label,
  )

/**
 * Микрофоны окна для выбора (ADR 0154): список сейчас и при каждой перемене устройств - гарнитуру
 * втыкают ровно тогда, когда открыли настройки (урок callmate). refresh - перечитать после
 * доступа к микрофону: до него Chromium имён не даёт.
 */
export const useMicrophones = () => {
  const [devices, setDevices] = useState<MicDevice[]>([])

  const refresh = useCallback(() => {
    void listMicrophones()
      .then((next) => setDevices((current) => (sameDevices(current, next) ? current : next)))
      .catch((error: unknown) => console.warn('Voice: the microphone list is unavailable', error))
  }, [])

  useEffect(() => {
    const media = globalThis.navigator.mediaDevices as MediaDevices | undefined

    refresh()
    media?.addEventListener('devicechange', refresh)

    return () => media?.removeEventListener('devicechange', refresh)
  }, [refresh])

  return { devices, refresh }
}

/**
 * Проверка микрофона в настройках: уровень того входа, который откроет звонок, пока человек её не
 * выключит. Открылся - onOpened (доступ есть, имена входов можно перечитать); не открылся -
 * failed, проверка гаснет.
 */
export const useMicCheck = (choice: VoiceMicrophone | null, onOpened: () => void) => {
  const [isChecking, setChecking] = useState(false)
  const [level, setLevel] = useState(0)
  const [failed, setFailed] = useState(false)
  const choiceId = choice?.id ?? null
  const choiceLabel = choice?.label ?? ''

  useEffect(() => {
    if (!isChecking) return

    let isStopped = false
    let meter: MicLevel | null = null
    const wanted = choiceId ? { id: choiceId, label: choiceLabel } : null

    void listDevices()
      .then((devices) => startMicLevel(pickMicrophone(wanted, inputsOf(devices)), setLevel))
      .then((opened) => {
        if (isStopped) return opened.stop()

        meter = opened
        onOpened()
      })
      .catch((error: unknown) => {
        console.warn('Voice: the microphone check did not open', error)
        if (isStopped) return

        setFailed(true)
        setChecking(false)
      })

    return () => {
      isStopped = true
      meter?.stop()
    }
  }, [isChecking, choiceId, choiceLabel, onOpened])

  const toggle = () => {
    setFailed(false)
    setLevel(0)
    setChecking((on) => !on)
  }

  return { isChecking, level: isChecking ? level : 0, failed, toggle }
}
