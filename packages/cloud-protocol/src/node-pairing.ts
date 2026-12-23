import {
  hkdfSync,
  createHash,
  randomBytes,
  diffieHellman,
  createCipheriv,
  type KeyObject,
  createPublicKey,
  createDecipheriv,
  generateKeyPairSync,
} from 'node:crypto'

import type { PairHalf } from './account-api.ts'

/**
 * Передача ключа аккаунта новому компьютеру (ADR 0276). Оба делают разовую пару X25519 и случайное
 * число. Новый сначала присылает только отпечаток своих (обязательство), другой показывает свои,
 * и лишь потом новый открывает обязательство. Из всего этого оба считают одно шестизначное число:
 * человек сверяет его глазами. Сервер, который захотел бы встать посередине со своими ключами,
 * должен выбрать их до того, как узнает числа обеих сторон, - совпадение один раз на миллион.
 */

export type PairSecret = PairHalf & { privateKey: KeyObject }

const LABEL = 'agentic-workstation/pair/v1'
const NONCE_BYTES = 12
const TAG_BYTES = 16

const hash = (...parts: string[]) => createHash('sha256').update(parts.join('\n'))

/** Разовая пара и число одной стороны. */
export const newPairSecret = (): PairSecret => {
  const { publicKey, privateKey } = generateKeyPairSync('x25519')

  return {
    key: String(publicKey.export({ format: 'jwk' }).x),
    nonce: randomBytes(32).toString('base64url'),
    privateKey,
  }
}

/** Обязательство нового компьютера: до ответа другого видно только оно. */
export const pairCommitment = (half: PairHalf): string =>
  hash(LABEL, 'commit', half.key, half.nonce).digest('base64url')

/** Ход передачи: обе половины по порядку (новый компьютер, другой) и ключ аккаунта. */
export type PairTranscript = { joining: PairHalf; trusted: PairHalf; account: string }

const transcriptOf = ({ joining, trusted, account }: PairTranscript): string[] => [
  LABEL,
  joining.key,
  joining.nonce,
  trusted.key,
  trusted.nonce,
  account,
]

/** Число, которое человек сверяет на двух экранах: шесть цифр. */
export const pairNumber = (transcript: PairTranscript): string => {
  const bytes = hash(...transcriptOf(transcript), 'number').digest()

  return String(bytes.readUIntBE(0, 6) % 1_000_000).padStart(6, '0')
}

/** Ключ шифра передачи: общий секрет двух пар вместе со всем ходом. */
const sealKeyOf = (privateKey: KeyObject, theirs: string, transcript: PairTranscript): Buffer => {
  const publicKey = createPublicKey({
    key: { kty: 'OKP', crv: 'X25519', x: theirs },
    format: 'jwk',
  })
  const shared = diffieHellman({ privateKey, publicKey })
  const salt = hash(...transcriptOf(transcript), 'salt').digest()

  return Buffer.from(hkdfSync('sha256', shared, salt, `${LABEL}/seal`, 32))
}

/** Ключ аккаунта шифром для нового компьютера; own - пара того, кто отдаёт. */
export const sealForPair = (
  secret: Buffer,
  own: PairSecret,
  transcript: PairTranscript,
): string => {
  const nonce = randomBytes(NONCE_BYTES)
  const cipher = createCipheriv(
    'aes-256-gcm',
    sealKeyOf(own.privateKey, transcript.joining.key, transcript),
    nonce,
  )
  const body = Buffer.concat([cipher.update(secret), cipher.final()])

  return Buffer.concat([nonce, body, cipher.getAuthTag()]).toString('base64url')
}

/** Ключ аккаунта из шифра; null - шифр не для этой передачи или испорчен. */
export const openFromPair = (
  sealed: string,
  own: PairSecret,
  transcript: PairTranscript,
): Buffer | null => {
  const bytes = Buffer.from(sealed, 'base64url')

  if (bytes.length <= NONCE_BYTES + TAG_BYTES) return null

  try {
    const decipher = createDecipheriv(
      'aes-256-gcm',
      sealKeyOf(own.privateKey, transcript.trusted.key, transcript),
      bytes.subarray(0, NONCE_BYTES),
    )

    decipher.setAuthTag(bytes.subarray(bytes.length - TAG_BYTES))

    return Buffer.concat([
      decipher.update(bytes.subarray(NONCE_BYTES, bytes.length - TAG_BYTES)),
      decipher.final(),
    ])
  } catch {
    return null
  }
}
