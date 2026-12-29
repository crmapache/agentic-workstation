import { createHmac } from 'node:crypto'

import { macInput } from '@agentic-workstation/remote-protocol/crypto-spec'

/**
 * Метки свои, а не пары телефона: доказательство, сделанное для ключа провайдера, не годится для
 * Remote Control, и наоборот, даже через тот же релей.
 */
const HELLO = 'aw/share/v1/hello'

const WELCOME = 'aw/share/v1/welcome'

const REFUSED = 'aw/share/v1/refused'

/** Почему хозяин не пустил. taken - ключ уже привязан к другому компьютеру. */
export type ShareRefusal = 'revoked' | 'expired' | 'taken' | 'version'

export const SHARE_REFUSALS: readonly ShareRefusal[] = ['revoked', 'expired', 'taken', 'version']

/** Кто с кем говорит и какими ключами: всё это под доказательством. */
export type Parties = {
  keyId: string
  host: string
  guest: string
  staticPub: string
  ephemeralPub: string
}

const mac = (secret: Uint8Array, label: string, parts: readonly string[]): Buffer =>
  createHmac('sha256', secret)
    .update(macInput([label, ...parts]))
    .digest()

const partsOf = (parties: Parties) => [
  parties.keyId,
  parties.host,
  parties.guest,
  parties.staticPub,
  parties.ephemeralPub,
]

/** Гость знает секрет ключа, и эти два его открытых ключа - его. */
export const helloProof = (secret: Uint8Array, guest: Parties): Buffer =>
  mac(secret, HELLO, partsOf(guest))

/**
 * Ответ хозяина. Одноразовый ключ гостя тоже под ним: ответ на прошлое приветствие, записанный
 * релеем, на новое не подойдёт.
 */
export const welcomeProof = (
  secret: Uint8Array,
  host: Parties,
  guestEphemeralPub: string,
): Buffer => mac(secret, WELCOME, [...partsOf(host), guestEphemeralPub])

/** Отказ под секретом ключа: релей не может сказать гостю «тебя отозвали» за хозяина. */
export const refusedProof = (
  secret: Uint8Array,
  parties: { keyId: string; host: string; guest: string; guestEphemeralPub: string },
  reason: ShareRefusal,
): Buffer =>
  mac(secret, REFUSED, [
    parties.keyId,
    parties.host,
    parties.guest,
    parties.guestEphemeralPub,
    reason,
  ])
