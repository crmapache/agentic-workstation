import { startMicCapture } from './mic-capture'
import type { MicCapture } from './mic-capture'
import { inputsOf, listDevices, pickMicrophone, defaultInputLabel } from './mic-devices'
import type { MicDevice } from './mic-devices'

/** Системный вход: id для открытия нет, а сменился ли он - видно по его имени. */
const SYSTEM = 'system:'

/**
 * Что открыть под выбор человека сейчас: id выбранного входа или «системный» с именем
 * системного входа - по нему видно, что человек сменил вход в системе.
 */
const targetOf = async (choice: MicDevice | null): Promise<string> => {
  const devices = await listDevices()

  return pickMicrophone(choice, inputsOf(devices)) ?? `${SYSTEM}${defaultInputLabel(devices) ?? ''}`
}

const deviceIdOf = (target: string): string | null => (target.startsWith(SYSTEM) ? null : target)

/**
 * Микрофон звонка из окна с выбором входа (ADR 0154). Открывает выбранный вход, а его нет -
 * системный. Посреди звонка переоткрывается сам, когда вход пропал (выдернули гарнитуру - поток
 * кончился), выбранный вернулся или сменился системный (подключили AirPods): иначе звонок молча
 * слушал бы пустоту или не тот микрофон. Не открылся вовсе - onLost: звонок без микрофона не
 * должен висеть немым.
 */
export const startMicLine = async (
  onFrame: (pcm: Uint8Array) => void,
  choice: MicDevice | null,
  onLost: (error: unknown) => void,
): Promise<MicCapture> => {
  const media = navigator.mediaDevices
  let muted = false
  let isStopped = false
  // Список устройств не прочёлся - звонок всё равно слушает, системным входом.
  let target = await targetOf(choice).catch(() => SYSTEM)
  let capture: MicCapture | null = null
  let queue: Promise<void> = Promise.resolve()

  /** Переоткрыть по очереди: перемены устройств идут пачкой, потоки не должны наезжать. */
  const reopen = (force: boolean) => {
    queue = queue.then(async () => {
      if (isStopped) return

      const next = await targetOf(choice).catch(() => target)

      if (isStopped || (!force && next === target)) return

      capture?.stop()
      capture = null
      target = next

      try {
        const opened = await open()

        if (isStopped) opened.stop()
        else capture = opened
      } catch (error) {
        if (!isStopped) onLost(error)
      }
    })
  }

  const open = async (): Promise<MicCapture> => {
    const opened = await startMicCapture(onFrame, {
      deviceId: deviceIdOf(target),
      onEnded: () => reopen(true),
    })

    opened.setMuted(muted)

    return opened
  }

  const handleDeviceChange = () => reopen(false)

  capture = await open()
  media.addEventListener('devicechange', handleDeviceChange)

  return {
    stop: () => {
      isStopped = true
      media.removeEventListener('devicechange', handleDeviceChange)
      capture?.stop()
      capture = null
    },
    setMuted: (next) => {
      muted = next
      capture?.setMuted(next)
    },
  }
}
