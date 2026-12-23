import { useSettingsStore } from '../../features/settings/settings.store'
import { CloudButton } from '../../features/cloud/CloudButton/CloudButton'

/** Облако - часть аккаунта: значок ведёт в его раздел настроек. */
const openAccount = () => useSettingsStore.getState().openSection('account')

/**
 * Значок облака для шапок трекера и хранилища (CloudButtonContext). Элемент один на всё окно:
 * значение контекста не меняется, и виды не перерисовываются вслед за раскладкой.
 */
export const CLOUD_BUTTON = <CloudButton onOpen={openAccount} />
