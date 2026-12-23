/**
 * Облако IDE (ADR 0102, 0168, 0208) глазами окна: состояние значка, отказы и ответ на ключ. Один
 * аккаунт на трекер и хранилище секретов - поэтому свои типы, а не типы трекера.
 */

/** Состояние облака: окно показывает его значком на шапках трекера и хранилища. */
export type CloudStatus = 'off' | 'connecting' | 'synced' | 'syncing' | 'offline' | 'error'

/**
 * Почему облако не работает: код для окна. removed - компьютер убрали из аккаунта, unknown - аккаунт
 * ждёт входа по почте с этого компьютера, deleted - аккаунт удалён (ADR 0276).
 */
export type CloudFailure =
  | 'noKeychain'
  | 'keyLost'
  | 'rejected'
  | 'accountFull'
  | 'recordsFull'
  | 'removed'
  | 'unknown'
  | 'deleted'
  | 'server'
  | 'badReply'

export type CloudState = {
  status: CloudStatus
  /** Начало отпечатка ключа аккаунта: видно, один ли аккаунт на двух компьютерах. */
  accountId: string | null
  /** Ключ уже копировали: до этого значок облака зовёт сохранить ключ. */
  keySaved: boolean
  lastSyncAt: number | null
  /** Правки, которые ещё не ушли в облако. */
  pending: number
  failure: CloudFailure | null
}

/** Почему ключ не принят: не ключ, нет связки ключей, человек отказался в окне подтверждения. */
export type CloudKeyCode = 'badKey' | 'noKeychain' | 'cancelled'

export type CloudKeyOutcome = { ok: true; state: CloudState } | { ok: false; code: CloudKeyCode }
