import type { ProviderId } from '@shared/providers'
import { isProviderId } from '@shared/providers'
import { isRecord } from '@shared/records'
import type { ShareUsage } from '@shared/sharing'

import { isAddress } from '@agentic-workstation/remote-protocol/frame'

export type StoredGuest = {
  address: string
  /** Открытый ключ гостя: адрес один, а ключ должен быть тот же, что при первом входе. */
  staticPub: string
  label: string
  since: number
}

export type StoredSharedKey = {
  id: string
  provider: ProviderId
  accountId: string
  /** Кто был в аккаунте, когда им поделились; пусто - ещё не узнали. */
  who: string
  /** Аккаунт сменил владельца: ключ на паузе, пока хозяин не решит сам. */
  replaced: boolean
  label: string
  createdAt: number
  expiresAt: number | null
  dailyTokens: number | null
  paused: boolean
  guest: StoredGuest | null
  lastSeenAt: number | null
  /** Расход дня day (`ГГГГ-ММ-ДД` по местным часам хозяина) и за всё время. */
  day: string
  today: ShareUsage
  total: ShareUsage
}

export type StoredJoinedKey = {
  id: string
  provider: ProviderId
  host: string
  hostLabel: string
  addedAt: number
}

/** Файл `sharing.json` в userData. Закрытые ключи и секреты - только запечатанными хранилищем. */
export type StoredSharing = {
  format: typeof SHARING_FORMAT
  identity: string
  signing: string
  shared: StoredSharedKey[]
  joined: StoredJoinedKey[]
  /** Отозванные, свежие в конце: гость, вернувшийся позже, узнаёт причину, а не тишину. */
  revoked: string[]
  /** Секреты ключей по id: выданных, вставленных и отозванных. */
  secrets: Record<string, string>
}

export const SHARING_FORMAT = 'aw-sharing/1'

export const REVOKED_KEPT = 64

export const NO_USAGE: ShareUsage = { turns: 0, tokens: 0 }

export const emptySharing = (): StoredSharing => ({
  format: SHARING_FORMAT,
  identity: '',
  signing: '',
  shared: [],
  joined: [],
  revoked: [],
  secrets: {},
})

const text = (value: unknown, max = 200): string =>
  typeof value === 'string' && value.length <= max ? value : ''

const time = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0

const timeOrNull = (value: unknown): number | null => (value === null ? null : time(value))

const usage = (value: unknown): ShareUsage =>
  isRecord(value) ? { turns: time(value['turns']), tokens: time(value['tokens']) } : NO_USAGE

const guest = (value: unknown): StoredGuest | null =>
  isRecord(value) && isAddress(value['address']) && text(value['staticPub'], 400)
    ? {
        address: value['address'],
        staticPub: text(value['staticPub'], 400),
        label: text(value['label']),
        since: time(value['since']),
      }
    : null

const sharedKey = (value: unknown): StoredSharedKey[] => {
  if (!isRecord(value) || !isAddress(value['id']) || !isProviderId(value['provider'])) return []

  return [
    {
      id: value['id'],
      provider: value['provider'],
      accountId: text(value['accountId']),
      who: text(value['who'], 400),
      replaced: value['replaced'] === true,
      label: text(value['label']),
      createdAt: time(value['createdAt']),
      expiresAt: timeOrNull(value['expiresAt']),
      dailyTokens: timeOrNull(value['dailyTokens']),
      paused: value['paused'] === true,
      guest: guest(value['guest']),
      lastSeenAt: timeOrNull(value['lastSeenAt']),
      day: text(value['day'], 10),
      today: usage(value['today']),
      total: usage(value['total']),
    },
  ]
}

const joinedKey = (value: unknown): StoredJoinedKey[] =>
  isRecord(value) &&
  isAddress(value['id']) &&
  isAddress(value['host']) &&
  isProviderId(value['provider'])
    ? [
        {
          id: value['id'],
          provider: value['provider'],
          host: value['host'],
          hostLabel: text(value['hostLabel']),
          addedAt: time(value['addedAt']),
        },
      ]
    : []

const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])

/** Файл как есть - в проверенное состояние; чужой формат или негодная запись - без неё. */
export const parseSharing = (raw: unknown): StoredSharing => {
  if (!isRecord(raw) || raw['format'] !== SHARING_FORMAT) return emptySharing()

  const secrets = isRecord(raw['secrets']) ? raw['secrets'] : {}

  return {
    format: SHARING_FORMAT,
    identity: text(raw['identity'], 4096),
    signing: text(raw['signing'], 4096),
    shared: list(raw['shared']).flatMap(sharedKey),
    joined: list(raw['joined']).flatMap(joinedKey),
    revoked: list(raw['revoked']).filter(isAddress).slice(-REVOKED_KEPT),
    secrets: Object.fromEntries(
      Object.entries(secrets).filter(
        (entry): entry is [string, string] => isAddress(entry[0]) && typeof entry[1] === 'string',
      ),
    ),
  }
}
