import type { RemoteDevice } from '@shared/remote'

/**
 * Что удалённый доступ хранит на диске (`remote.json` в userData). Ключи - только
 * запечатанными системным хранилищем (safeStorage): открытым файлом закрытый ключ IDE
 * и секреты пар не лежат никогда.
 */
export type StoredRemote = {
  /** Адрес IDE на релее: 16 случайных байт base64url, ни о машине, ни о человеке. */
  agentId: string
  enabled: boolean
  /** Свой релей; пусто - публичный. */
  relay: string
  devices: RemoteDevice[]
  /**
   * Отпущенные адреса, свежие в конце. Надгробие, а не запись: ключей нет, но
   * вернувшемуся устройству можно сказать «тебя отпустили», а не молчать, как
   * выключенный ноутбук.
   */
  revoked: string[]
  /** Закрытый ключ IDE (PKCS8), запечатанный хранилищем; пусто - ещё не создан. */
  identity: string
  /** Долгие ключи пар по устройству, запечатанные хранилищем. */
  secrets: Record<string, string>
}

/** Сколько надгробий помнить: устройство, отпущенное год назад, встретит тишину, как раньше. */
export const REVOKED_REMEMBERED = 32

const ADDRESS = /^[A-Za-z0-9_-]{22}$/

export const emptyRemote = (): StoredRemote => ({
  agentId: '',
  enabled: false,
  relay: '',
  devices: [],
  revoked: [],
  identity: '',
  secrets: {},
})

const text = (value: unknown, max = 4096): string =>
  typeof value === 'string' && value.length <= max ? value : ''

const time = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0

const parseDevice = (value: unknown): RemoteDevice | null => {
  if (typeof value !== 'object' || value === null) return null

  const device = value as Record<string, unknown>
  const id = text(device['id'], 64)

  if (!ADDRESS.test(id)) return null

  return {
    id,
    label: text(device['label'], 80) || 'A device',
    fingerprint: text(device['fingerprint'], 32),
    pairedAt: time(device['pairedAt']),
    lastSeenAt: time(device['lastSeenAt']),
  }
}

/** Файл как есть - в проверенное состояние; негодное поле - по умолчанию, а не падение. */
export const parseStoredRemote = (raw: unknown): StoredRemote => {
  if (typeof raw !== 'object' || raw === null) return emptyRemote()

  const stored = raw as Record<string, unknown>
  const devices = Array.isArray(stored['devices'])
    ? stored['devices'].map(parseDevice).filter((device) => device !== null)
    : []
  const revoked = Array.isArray(stored['revoked'])
    ? stored['revoked'].filter((id): id is string => typeof id === 'string' && ADDRESS.test(id))
    : []
  const secrets: Record<string, string> = {}
  const rawSecrets = stored['secrets']

  if (typeof rawSecrets === 'object' && rawSecrets !== null) {
    for (const [id, sealed] of Object.entries(rawSecrets as Record<string, unknown>)) {
      if (ADDRESS.test(id) && typeof sealed === 'string') secrets[id] = sealed
    }
  }

  return {
    agentId: ADDRESS.test(text(stored['agentId'])) ? text(stored['agentId']) : '',
    enabled: stored['enabled'] === true,
    relay: text(stored['relay'], 512),
    devices,
    revoked: revoked.slice(-REVOKED_REMEMBERED),
    identity: text(stored['identity'], 8192),
    secrets,
  }
}

/** Отпустить устройство: запись и секрет уходят, надгробие встаёт последним. */
export const withRevoked = (stored: StoredRemote, deviceId: string): StoredRemote => {
  const { [deviceId]: _gone, ...secrets } = stored.secrets

  return {
    ...stored,
    devices: stored.devices.filter((device) => device.id !== deviceId),
    secrets,
    revoked: [...stored.revoked.filter((id) => id !== deviceId), deviceId].slice(
      -REVOKED_REMEMBERED,
    ),
  }
}

/** Новое или вернувшееся устройство: запись заменяется, надгробие с него снимается. */
export const withDevice = (
  stored: StoredRemote,
  device: RemoteDevice,
  sealed: string,
): StoredRemote => ({
  ...stored,
  devices: [...stored.devices.filter((item) => item.id !== device.id), device],
  secrets: { ...stored.secrets, [device.id]: sealed },
  revoked: stored.revoked.filter((id) => id !== device.id),
})

/**
 * Адрес релея можно только защищённый: телефону `crypto.subtle` дают лишь в
 * защищённом контексте. Исключение - localhost для разработки. Хост разбирается, а не
 * сравнивается префиксом: «ws://localhost.example.com» - чужой сервер.
 */
export const isSecureRelay = (url: string): boolean => {
  try {
    const parsed = new URL(url)

    if (parsed.protocol === 'wss:') return parsed.hostname !== ''

    return (
      parsed.protocol === 'ws:' && ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname)
    )
  } catch {
    return false
  }
}
