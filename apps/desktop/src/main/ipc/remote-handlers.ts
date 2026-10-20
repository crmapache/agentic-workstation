import type { RemoteInvokeContract } from '@shared/ipc/remote.contract'

import type { RemoteService } from '../remote/remote-service'
import type { InvokeHandlers } from './handle'
import { assertString } from './validate'

/** Адрес устройства - 22 символа base64url; иное не устройство. */
const DEVICE_ID = /^[A-Za-z0-9_-]{22}$/

/** Адрес релея - одна строка разумной длины; защищённость проверит сервис. */
const MAX_RELAY_URL = 512

/**
 * Каналы экрана Remote access: включить, адрес релея, пара, отзыв. Только разбор и
 * проверка - решает RemoteService.
 */
export const createRemoteHandlers = (
  remote: RemoteService,
): Pick<InvokeHandlers, keyof RemoteInvokeContract> => ({
  'remote:getState': () => remote.view(),
  'remote:setEnabled': ({ enabled }) => remote.setEnabled(enabled === true),
  'remote:setRelay': ({ url }) => {
    assertString(url, 'url')

    if (url.length > MAX_RELAY_URL) throw new Error('Слишком длинный адрес релея')

    return remote.setRelay(url)
  },
  'remote:startPairing': () => remote.startPairing(),
  'remote:cancelPairing': () => remote.cancelPairing(),
  'remote:approvePairing': () => remote.approvePairing(),
  'remote:revoke': ({ deviceId }) => {
    assertString(deviceId, 'deviceId')

    if (!DEVICE_ID.test(deviceId)) throw new Error('Недопустимый id устройства')

    return remote.revoke(deviceId)
  },
})
