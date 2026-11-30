/**
 * Входы звука окна (ADR 0154): какие микрофоны есть и какой открыть под выбор человека. Уроки
 * callmate: id выбранного входа протухает (гарнитуру отключили, а настройки его помнят) - тогда
 * системный вход, а не звонок без микрофона; имена входов Chromium отдаёт только после доступа к
 * микрофону - до него имени нет.
 */

/** Вход, каким его видит окно: id Chromium и имя («AirPods Pro»); имени до доступа нет - пусто. */
export type MicDevice = { id: string; label: string }

/** Устройство из enumerateDevices - только то, что нужно здесь. */
type DeviceInfo = Pick<MediaDeviceInfo, 'kind' | 'deviceId' | 'label'>

/**
 * Ненастоящие входы Chromium: «системный» (мак и Windows) и «для связи» (Windows). Системный
 * человек выбирает отдельным пунктом, а «для связи» - тот же системный под другим именем.
 */
const VIRTUAL_IDS: ReadonlySet<string> = new Set(['default', 'communications'])

/** Настоящие микрофоны из списка устройств окна. */
export const inputsOf = (devices: readonly DeviceInfo[]): MicDevice[] =>
  devices
    .filter((device) => device.kind === 'audioinput' && device.deviceId !== '')
    .filter((device) => !VIRTUAL_IDS.has(device.deviceId))
    .map((device) => ({ id: device.deviceId, label: device.label }))

/**
 * Какой вход открыть под выбор человека: тот же id, иначе вход с тем же именем (id сменился
 * после переподключения или сброса прав), иначе null - системный.
 */
export const pickMicrophone = (
  choice: MicDevice | null,
  inputs: readonly MicDevice[],
): string | null => {
  if (!choice) return null

  const same = inputs.find((input) => input.id === choice.id)

  if (same) return same.id

  return (choice.label && inputs.find((input) => input.label === choice.label)?.id) || null
}

/**
 * Имя системного входа сейчас («Default - AirPods Pro» у Chromium): сменилось - человек сменил
 * вход в системе или подключил гарнитуру. Нет такого входа - null.
 */
export const defaultInputLabel = (devices: readonly DeviceInfo[]): string | null =>
  devices.find((device) => device.kind === 'audioinput' && device.deviceId === 'default')?.label ??
  null

/** Устройства окна сейчас; нет доступа к устройствам (старый браузер) - пусто. */
export const listDevices = async (): Promise<DeviceInfo[]> => {
  const media = globalThis.navigator?.mediaDevices as MediaDevices | undefined

  return media ? media.enumerateDevices() : []
}

/** Микрофоны окна сейчас - для выбора в настройках. */
export const listMicrophones = async (): Promise<MicDevice[]> => inputsOf(await listDevices())
