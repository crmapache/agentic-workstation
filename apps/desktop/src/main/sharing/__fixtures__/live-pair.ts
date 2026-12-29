import type { ProviderId } from '@shared/providers'

import type { SharingDeps } from '../sharing-service'
import { SharingService } from '../sharing-service'
import type { StoredSharing } from '../store/sharing-state'
import type { JsonFile } from '../../storage/json-file'

const vault = {
  available: () => true,
  seal: (plain: Buffer) => plain.toString('base64'),
  open: (sealed: string) => Buffer.from(sealed, 'base64'),
}

const memoryFile = () =>
  ({
    read: () => Promise.resolve(null),
    write: () => Promise.resolve(),
  }) as unknown as JsonFile<StoredSharing>

/** Две IDE на настоящем релее (его поднимает тест): хозяин выпустил ключ, гость его вставил и вошёл. */
export const startPair = async (
  relayUrl: string,
  provider: ProviderId,
  startAgent: SharingDeps['startAgent'],
) => {
  const ide = (label: string, start: SharingDeps['startAgent']) =>
    SharingService.load({
      file: memoryFile(),
      vault,
      relayUrl,
      machine: () => ({ label, app: '0' }),
      startAgent: start,
      offers: () => [{ provider, accountId: '', name: '', plan: '' }],
      onView: () => undefined,
    })
  const host = await ide('host', startAgent)
  const guest = await ide('guest', () => Promise.reject(new Error('not a host')))
  const { key } = await host.share({
    provider,
    accountId: '',
    label: 'Dima',
    days: null,
    dailyTokens: null,
  })

  await guest.join(key)

  for (let wait = 0; guest.view().joined[0]?.state !== 'online'; wait += 1) {
    if (wait > 200) throw new Error('the guest did not get online')

    await new Promise((resolve) => setTimeout(resolve, 25))
  }

  return {
    host,
    guest,
    id: guest.view().joined[0]?.id ?? '',
    stop: async () => {
      await guest.shutdown()
      await host.shutdown()
    },
  }
}
