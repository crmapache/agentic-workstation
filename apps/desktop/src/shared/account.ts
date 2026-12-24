/**
 * Аккаунт IDE по почте (ADR 0276) глазами окна. Весь ход входа ведёт главный процесс: окно
 * показывает шаг и отдаёт ответы человека, ключей и жетонов входа не видит.
 */

/** Один компьютер аккаунта. */
export type AccountComputer = {
  /** Открытый ключ устройства: по нему компьютер убирают из списка. */
  key: string
  name: string
  platform: 'mac' | 'windows' | 'linux'
  app: string
  seenAt: number
  isHere: boolean
}

/** Занятое место: считает его сервер, IDE сама ничего не складывает. Байты. */
export type AccountSpace = {
  limit: number
  records: number
  files: number
  artifacts: number
  reserved: number
}

/** Что на этом компьютере уже есть и ещё не в аккаунте почты. */
export type AccountHoldings = { boards: number; secrets: number; artifacts: number }

/** Что сделать со своим при входе в чужой по ключу аккаунт. */
export type AccountMerge = 'all' | 'boards' | 'none'

/** Шаг входа. */
export type AccountStep =
  | { kind: 'signedOut' }
  /** Код отправлен: сколько попыток осталось и с какого времени можно просить новый. */
  | { kind: 'code'; email: string; triesLeft: number; againAt: number; expiresAt: number }
  /**
   * У почты уже есть аккаунт, а ключа здесь нет: ждём «да» другого компьютера. number - число, которое
   * должно стоять на обоих экранах; null - другой компьютер ещё не ответил.
   */
  | {
      kind: 'joining'
      email: string
      number: string | null
      from: string | null
      isDenied: boolean
    }
  /** Ключ получен, но здесь есть своё: что с ним делать. */
  | { kind: 'merge'; email: string; holdings: AccountHoldings }
  | { kind: 'signedIn'; email: string }

/** Почему компьютер оказался вне аккаунта не по своей воле. */
export type AccountLoss = 'removed' | 'unknown' | 'deleted'

export type AccountState = {
  step: AccountStep
  loss: AccountLoss | null
  /** Список компьютеров и место; null - ещё не спрашивали или облако выключено. */
  info: { computers: AccountComputer[]; olderSeenAt: number | null; space: AccountSpace } | null
}

/** Почему не вышло; слова пишет окно. */
export type AccountErrorCode =
  | 'badEmail'
  | 'badKey'
  | 'wrongKey'
  | 'tooOften'
  | 'mailFailed'
  | 'offline'
  | 'signedOut'
  | 'cancelled'
  | 'noKeychain'
  | 'filesMissing'
  | 'server'

export type AccountOutcome =
  | { ok: true; state: AccountState }
  | {
      ok: false
      code: AccountErrorCode
      state: AccountState
      /** filesMissing - сколько файлов не скачалось из прежнего аккаунта. */
      count?: number
    }

/** Крупное в аккаунте: его можно удалить навсегда ради места (Settings → Account). */
export type BigItem = {
  id: string
  /** artifact - страница со всеми версиями; file - файл комментария трекера. */
  kind: 'artifact' | 'file'
  title: string
  /** Номер карточки, где лежит файл; у страницы - null. */
  card: number | null
  size: number
  at: number
  isPublic: boolean
  /** Страница уже в корзине: сама уйдёт через 30 дней, а место занимает. */
  isTrashed: boolean
}
