/**
 * Удалённый доступ с телефона: IDE звонит на релей и говорит с телефонным клиентом
 * amazing-claude-code его протоколом. Владелец - главный процесс (main/remote), окно
 * рисует экран Remote access по этому виду.
 */

/**
 * Как идёт связь с релеем. Разные слова - разные лекарства: reconnecting лечится само
 * (туннель, крышка ноутбука), relayDown - чужой сервер, refused не пройдёт и через час.
 */
export type RemoteLinkState =
  'idle' | 'connecting' | 'connected' | 'reconnecting' | 'relayDown' | 'refused'

/** Спаренное устройство. Имя назвало само устройство - ему не доверяют, отпечаток сверяют. */
export type RemoteDevice = {
  id: string
  label: string
  fingerprint: string
  pairedAt: number
  /** Когда устройство последний раз доказало, что это оно (мс); 0 - не слышали. */
  lastSeenAt: number
}

/** Код пары на экране: адрес за QR (секрет - после #) и когда он перестанет работать (мс). */
export type RemotePairingOffer = { url: string; expiresAt: number }

/** Устройство доказало, что видело код, и ждёт «Allow» человека. */
export type RemotePendingDevice = { deviceId: string; label: string; fingerprint: string }

/** Всё, что рисует экран Remote access, - каждый раз целиком. */
export type RemoteView = {
  state: RemoteLinkState
  enabled: boolean
  /** Адрес релея из настроек; пусто - публичный (defaultRelay). */
  relay: string
  defaultRelay: string
  /** Адрес этой IDE на релее - 22 символа, не связанные ни с машиной, ни с человеком. */
  agentId: string
  /** Отпечаток ключа этой IDE: телефон показывает его при паре. */
  fingerprint: string
  /** false - ключам негде храниться (нет системного хранилища): пара не переживёт перезапуск. */
  keysKept: boolean
  devices: RemoteDevice[]
  pairing: RemotePairingOffer | null
  pending: RemotePendingDevice | null
  /** Сколько устройств сейчас смотрят проект, по папке проекта: «◉ N» в ряду вкладок. */
  watchers: Record<string, number>
}

/** Публичный релей: по умолчанию, если человек не указал свой. */
export const DEFAULT_RELAY_URL = 'wss://relay.mzpizote.com'
