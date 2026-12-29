import { isProviderId } from '@shared/providers'
import type { SharingInvokeContract } from '@shared/ipc/sharing.contract'

import { isAddress } from '@agentic-workstation/remote-protocol/frame'

import type { SharingService } from '../sharing/sharing-service'
import type { InvokeHandlers } from './handle'
import { assertString } from './validate'

type SharingChannels = keyof SharingInvokeContract

const LABEL_MAX = 80

const DAYS_MAX = 3650

const keyId = (value: unknown): string => {
  if (!isAddress(value)) throw new Error('Такого ключа нет')

  return value
}

const label = (value: unknown): string => {
  assertString(value, 'label')

  return value.trim().slice(0, LABEL_MAX)
}

/** Целое больше нуля или null («без предела»). */
const limit = (value: unknown, max: number): number | null => {
  if (value === null) return null

  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1 || value > max) {
    throw new Error('Предел ключа - целое число больше нуля')
  }

  return value
}

/** Каналы общих аккаунтов (ADR 0309): проверить запрос и позвать сервис. */
export const createSharingHandlers = (
  sharing: SharingService,
): Pick<InvokeHandlers, SharingChannels> => ({
  'sharing:get': () => sharing.view(),
  'sharing:share': (request) => {
    if (!isProviderId(request.provider)) throw new Error('Такого провайдера нет')

    assertString(request.accountId, 'accountId')

    return sharing.share({
      provider: request.provider,
      accountId: request.accountId,
      label: label(request.label),
      days: limit(request.days, DAYS_MAX),
      dailyTokens: limit(request.dailyTokens, Number.MAX_SAFE_INTEGER),
    })
  },
  'sharing:pause': ({ id, paused }) => sharing.setPaused(keyId(id), paused === true),
  'sharing:rename': (request) => sharing.rename(keyId(request.id), label(request.label)),
  'sharing:limit': ({ id, dailyTokens }) =>
    sharing.setLimit(keyId(id), limit(dailyTokens, Number.MAX_SAFE_INTEGER)),
  'sharing:revoke': ({ id }) => sharing.revoke(keyId(id)),
  'sharing:join': ({ key }) => {
    assertString(key, 'key')

    return sharing.join(key)
  },
  'sharing:leave': ({ id }) => sharing.leave(keyId(id)),
  'sharing:retry': ({ id }) => sharing.retry(keyId(id)),
})
