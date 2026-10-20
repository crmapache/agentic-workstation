import { randomBytes } from 'node:crypto'

import type { RemotePairingOffer, RemotePendingDevice } from '@shared/remote'

import type { KeyPair, SessionKeys } from '../wire/crypto'
import {
  agree,
  sameBytes,
  agentProof,
  deviceProof,
  fingerprint,
  exportPublic,
  importPublic,
  deriveSession,
  generateKeyPair,
} from '../wire/crypto'

/** Секрет в QR - 16 байт: не угадать и влезает в код. */
export const SECRET_BYTES = 16

/** Сколько код чего-то стоит: найти телефон хватает, забыть - тоже. */
export const OFFER_LIFETIME_MS = 3 * 60 * 1000

/** Неверный ответ код не сжигает (шум публичного релея), а серия - сжигает. */
export const MAX_ATTEMPTS = 5

type Offer = { secret: Buffer; expiresAt: number; attempts: number; used: boolean; url: string }

/** Устройство доказало, что видело код, и ждёт человека. Всё для ответа - уже здесь. */
export type PendingPairing = RemotePendingDevice & {
  keys: SessionKeys
  agentEphemeralPub: string
  proof: Buffer
  address: Buffer
}

/** С чем пришёл pairInit: поля из открытого кадра, ещё не проверенные. */
export type PairInit = {
  deviceId: string
  address: Buffer
  label: string
  staticPub: string
  ephemeralPub: string
  proof: string
}

/**
 * Адрес за QR. Всё важное - после #: фрагмент браузер серверу не шлёт никогда, и
 * секрет не попадёт в журналы релея даже в принципе. Ключ IDE - отпечатком: сам ключ
 * придёт через релей, а телефон сверит его с этим.
 */
export const offerUrl = (
  relayUrl: string,
  agentId: string,
  secret: Buffer,
  print: string,
): string => {
  const host = relayUrl
    .replace(/^wss:\/\//, 'https://')
    .replace(/^ws:\/\//, 'http://')
    .replace(/\/+$/, '')

  return `${host}/p#1.${agentId}.${secret.toString('base64url')}.${print.replaceAll(' ', '')}`
}

/**
 * Пара с телефоном (как Pairing и pairInit/approvePairing в ACC). Код живёт только в
 * памяти и только пока открыт экран; первое верное доказательство тратит его, что бы
 * человек ни решил дальше, - иначе отказанный мог бы прийти с тем же кодом снова.
 */
export class PairingDesk {
  private offer: Offer | null = null
  private waiting: PendingPairing | null = null

  constructor(private readonly clock: () => number = Date.now) {}

  /** Предложить пару: новый код на три минуты. */
  start(relayUrl: string, agentId: string, identity: KeyPair): RemotePairingOffer {
    const secret = randomBytes(SECRET_BYTES)
    const expiresAt = this.clock() + OFFER_LIFETIME_MS
    const print = fingerprint(exportPublic(identity.publicKey))
    const url = offerUrl(relayUrl, agentId, secret, print)

    this.offer = { secret, expiresAt, attempts: 0, used: false, url }
    this.waiting = null

    return { url, expiresAt }
  }

  /** Код на экране сейчас - если он ещё чего-то стоит. */
  current(): RemotePairingOffer | null {
    const offer = this.offer

    if (!offer || offer.used || this.clock() > offer.expiresAt) return null

    return { url: offer.url, expiresAt: offer.expiresAt }
  }

  pending(): RemotePendingDevice | null {
    const waiting = this.waiting

    return (
      waiting && {
        deviceId: waiting.deviceId,
        label: waiting.label,
        fingerprint: waiting.fingerprint,
      }
    )
  }

  /**
   * Устройство говорит, что видело код. Доказательство проверяется первым и за
   * постоянное время. true - устройство ждёт «Allow» человека.
   */
  take(init: PairInit, agentId: string, identity: KeyPair): boolean {
    const offer = this.offer

    if (!offer || offer.used || this.clock() > offer.expiresAt) return false

    const proof = Buffer.from(init.proof, 'base64')
    const expected = deviceProof(
      offer.secret,
      agentId,
      init.staticPub,
      init.ephemeralPub,
      init.deviceId,
    )

    if (!sameBytes(expected, proof)) {
      offer.attempts += 1

      if (offer.attempts >= MAX_ATTEMPTS) this.offer = null

      return false
    }

    const deviceStatic = importPublic(init.staticPub)
    const deviceEphemeral = importPublic(init.ephemeralPub)

    if (!deviceStatic || !deviceEphemeral) return false

    const ephemeral = generateKeyPair()
    const agentEphemeralPub = exportPublic(ephemeral.publicKey)
    const keys = deriveSession({
      staticSecret: agree(identity.privateKey, deviceStatic),
      ephemeralSecret: agree(ephemeral.privateKey, deviceEphemeral),
      qrSecret: offer.secret,
      agentId,
      deviceId: init.deviceId,
      agentEphemeralPub,
      deviceEphemeralPub: init.ephemeralPub,
    })

    offer.used = true
    this.waiting = {
      deviceId: init.deviceId,
      label: init.label.trim().slice(0, 80) || 'A device',
      fingerprint: fingerprint(init.staticPub),
      keys,
      agentEphemeralPub,
      proof: agentProof(
        offer.secret,
        agentId,
        init.deviceId,
        exportPublic(identity.publicKey),
        agentEphemeralPub,
      ),
      address: init.address,
    }

    return true
  }

  /** Человек сказал «да»: ждущее устройство уходит отсюда к ответу. */
  approve(): PendingPairing | null {
    const waiting = this.waiting

    this.waiting = null
    this.offer = null

    return waiting
  }

  /** «Нет» или «Stop offering»: код и ждущий - всё забыто. */
  cancel(): void {
    this.waiting = null
    this.offer = null
  }
}
