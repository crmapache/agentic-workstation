import type { ProviderId } from './providers'

/**
 * Общие аккаунты (ADR 0309): хозяин выпускает ключ на аккаунт провайдера, гость вставляет его в
 * свою IDE. Агент работает у хозяина, файлы, команды и харнес - у гостя.
 */

/** Расход ключа: ходы и токены (свежий ввод и ответ, без прочитанного из кэша). */
export type ShareUsage = { turns: number; tokens: number }

/**
 * waiting - ключ ещё никто не вставил; paused - хозяин поставил на паузу; spent - дневной потолок
 * исчерпан; expired - срок вышел.
 */
export type SharedKeyState = 'waiting' | 'offline' | 'online' | 'paused' | 'spent' | 'expired'

/** Ключ глазами хозяина. Самого ключа здесь нет: он показывается один раз, при выпуске. */
export type SharedKey = {
  id: string
  provider: ProviderId
  /** Аккаунт провайдера, на котором работает гость; пусто - обычный вход. */
  accountId: string
  /** Кому выдан - словами хозяина. */
  label: string
  createdAt: number
  expiresAt: number | null
  /** Потолок токенов в сутки; null - без потолка. */
  dailyTokens: number | null
  state: SharedKeyState
  /** В аккаунт вошёл другой человек: ключ на паузе, пока хозяин не снимет её сам. */
  replaced: boolean
  /** Компьютер, к которому ключ привязался первым входом. */
  guest: { label: string; since: number } | null
  lastSeenAt: number | null
  today: ShareUsage
  /** За 30 дней вместе с сегодняшним. */
  month: ShareUsage
  /** За всё время. */
  total: ShareUsage
}

/** Почему хозяин не пускает: revoked - ключ отозван, taken - привязан к другому компьютеру. */
export type JoinedRefusal = 'revoked' | 'expired' | 'taken' | 'version'

export type JoinedState =
  /** Связь поднимается. */
  | 'calling'
  /** Хозяин не отвечает: его IDE закрыта или компьютер спит. */
  | 'away'
  | 'online'
  /** На связи, но хозяин поставил ключ на паузу или потолок дня исчерпан. */
  | 'paused'
  | 'spent'
  | JoinedRefusal

/** Чужой аккаунт глазами гостя. */
export type JoinedKey = {
  id: string
  provider: ProviderId
  /** Как зовут компьютер хозяина; пусто - ещё не связывались. */
  hostLabel: string
  addedAt: number
  state: JoinedState
}

/** Аккаунт провайдера, которым можно поделиться: свой и вошедший. */
export type ShareOffer = {
  provider: ProviderId
  accountId: string
  /** Имя от человека или почта; пусто - обычный вход. */
  name: string
  plan: string
}

export type SharingView = {
  offers: ShareOffer[]
  /** Секреты лежат в системном хранилище; нет - ключи живут до перезапуска IDE. */
  keysKept: boolean
  shared: SharedKey[]
  joined: JoinedKey[]
}

export type ShareRequest = {
  provider: ProviderId
  accountId: string
  label: string
  /** Сколько дней ключ живёт; null - пока не отзовут. */
  days: number | null
  dailyTokens: number | null
}

/** Ключ нельзя взять: не ключ, обрезан, от новой IDE, уже вставлен, выпущен этой же IDE. */
export type JoinFault = 'not-a-key' | 'broken' | 'newer' | 'known' | 'own'
