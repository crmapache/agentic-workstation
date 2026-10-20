import type { KeyObject } from 'node:crypto'
import {
  hkdfSync,
  createHash,
  createHmac,
  diffieHellman,
  createCipheriv,
  createPublicKey,
  timingSafeEqual,
  createDecipheriv,
  createPrivateKey,
  generateKeyPairSync,
} from 'node:crypto'

/**
 * Половина IDE в запечатанном канале - то же, что Pairing.kt, Sealing.kt и Hkdf.kt в
 * amazing-claude-code и `webview/src/core/crypto.ts` в телефоне: та же кривая, те же
 * метки, тот же порядок входов. Вывод, разошедшийся на байт, даёт две стороны, которые
 * обе уверены, что шифруют верно, и не читают друг друга. Всё на `node:crypto`.
 */

/** P-256, а не X25519: у WebCrypto телефона на пару версий старше X25519 нет вовсе. */
const CURVE = 'prime256v1'

export const KEY_BYTES = 32

export const NONCE_PREFIX_BYTES = 4

const NONCE_BYTES = 12

const TAG_BYTES = 16

/** Ключи одного соединения: по ключу и префиксу nonce на направление, плюс долгий ключ. */
export type SessionKeys = {
  toDevice: Buffer
  toAgent: Buffer
  noncePrefixToDevice: Buffer
  noncePrefixToAgent: Buffer
  /** Долгий: по нему пара узнаёт друг друга при переподключении без QR. Ничего им не шифруется. */
  auth: Buffer
}

export type KeyPair = { privateKey: KeyObject; publicKey: KeyObject }

export const generateKeyPair = (): KeyPair => generateKeyPairSync('ec', { namedCurve: CURVE })

/** Публичный ключ на проводе - SPKI в base64: так его отдаёт и WebCrypto, и JDK. */
export const exportPublic = (key: KeyObject): string =>
  key.export({ type: 'spki', format: 'der' }).toString('base64')

/** Чужой публичный ключ; не ключ P-256 - null, а не исключение посреди разбора кадра. */
export const importPublic = (text: string): KeyObject | null => {
  try {
    const key = createPublicKey({ key: Buffer.from(text, 'base64'), format: 'der', type: 'spki' })

    return key.asymmetricKeyDetails?.namedCurve === CURVE ? key : null
  } catch {
    return null
  }
}

export const exportPrivate = (key: KeyObject): Buffer =>
  key.export({ type: 'pkcs8', format: 'der' })

export const importPrivate = (der: Buffer): KeyObject =>
  createPrivateKey({ key: der, format: 'der', type: 'pkcs8' })

/** Пара из сохранённого закрытого ключа: открытая половина выводится из него. */
export const restoreKeyPair = (der: Buffer): KeyPair => {
  const privateKey = importPrivate(der)

  return { privateKey, publicKey: createPublicKey(privateKey) }
}

/**
 * Общий секрет ECDH - координата x, 32 байта, как deriveBits(256) у WebCrypto и
 * generateSecret у JDK. Ключом напрямую не служит: только через HKDF.
 */
export const agree = (privateKey: KeyObject, publicKey: KeyObject): Buffer =>
  diffieHellman({ privateKey, publicKey })

/** HKDF-SHA256 (RFC 5869). Пустая соль - нули длины хеша, как требует стандарт. */
export const hkdf = (
  salt: Uint8Array,
  ikm: Uint8Array,
  info: string | Uint8Array,
  bytes: number,
): Buffer =>
  Buffer.from(
    hkdfSync(
      'sha256',
      ikm,
      salt,
      typeof info === 'string' ? Buffer.from(info, 'utf8') : info,
      bytes,
    ),
  )

const sha256 = (data: Uint8Array | string): Buffer => createHash('sha256').update(data).digest()

const sessionSalt = (agentId: string, deviceId: string, agentPub: string, devicePub: string) =>
  sha256(`${agentId}|${deviceId}|${agentPub}|${devicePub}`)

const directionKeys = (salt: Buffer, ikm: Buffer, auth: Buffer): SessionKeys => ({
  toDevice: hkdf(salt, ikm, 'acc/v1/agent-to-device', KEY_BYTES),
  toAgent: hkdf(salt, ikm, 'acc/v1/device-to-agent', KEY_BYTES),
  noncePrefixToDevice: hkdf(salt, ikm, 'acc/v1/nonce-a2d', NONCE_PREFIX_BYTES),
  noncePrefixToAgent: hkdf(salt, ikm, 'acc/v1/nonce-d2a', NONCE_PREFIX_BYTES),
  auth,
})

/** Долгий ключ пары - из статических половин, пустая соль, своя метка (longLivedAuth телефона). */
export const longLivedAuth = (staticSecret: Uint8Array): Buffer =>
  hkdf(new Uint8Array(0), staticSecret, 'acc/v1/auth', KEY_BYTES)

/**
 * Ключи свежей пары. Секрет из QR - тоже вход: релей, державший бы оба закрытых ключа,
 * без кода их не выведет. Входы и порядок - как Pairing.derive и deriveSession.
 */
export const deriveSession = (input: {
  staticSecret: Buffer
  ephemeralSecret: Buffer
  qrSecret: Buffer
  agentId: string
  deviceId: string
  agentEphemeralPub: string
  deviceEphemeralPub: string
}): SessionKeys => {
  const ikm = Buffer.concat([input.staticSecret, input.ephemeralSecret, input.qrSecret])
  const salt = sessionSalt(
    input.agentId,
    input.deviceId,
    input.agentEphemeralPub,
    input.deviceEphemeralPub,
  )

  return directionKeys(salt, ikm, longLivedAuth(input.staticSecret))
}

/** Переподключение: свежие эфемерные ключи, за которые ручается долгий. Без QR. */
export const resumeSession = (input: {
  auth: Buffer
  ephemeralSecret: Buffer
  agentId: string
  deviceId: string
  agentEphemeralPub: string
  deviceEphemeralPub: string
}): SessionKeys => {
  const salt = sessionSalt(
    input.agentId,
    input.deviceId,
    input.agentEphemeralPub,
    input.deviceEphemeralPub,
  )

  return directionKeys(salt, Buffer.concat([input.ephemeralSecret, input.auth]), input.auth)
}

/** HMAC по полям, каждое с нулевым байтом за ним: иначе два набора полей слились бы в один. */
const mac = (secret: Uint8Array, parts: readonly string[]): Buffer => {
  const hmac = createHmac('sha256', secret)

  for (const part of parts) {
    hmac.update(Buffer.from(part, 'utf8'))
    hmac.update(Buffer.from([0]))
  }

  return hmac.digest()
}

/** Доказательство телефона, что он видел QR: оба его ключа под ним. */
export const deviceProof = (
  secret: Uint8Array,
  agentId: string,
  deviceStaticPub: string,
  deviceEphemeralPub: string,
  deviceId: string,
): Buffer => mac(secret, ['acc-pair-v1', agentId, deviceStaticPub, deviceEphemeralPub, deviceId])

/** И ответ IDE: телефон проверяет его и отпечаток из QR. */
export const agentProof = (
  secret: Uint8Array,
  agentId: string,
  deviceId: string,
  agentStaticPub: string,
  agentEphemeralPub: string,
): Buffer => mac(secret, ['acc-pair-ack-v1', agentId, deviceId, agentStaticPub, agentEphemeralPub])

/** Двенадцать байт nonce: префикс направления и счётчик big-endian. */
const nonce = (prefix: Uint8Array, counter: bigint): Buffer => {
  const out = Buffer.alloc(NONCE_BYTES)

  out.set(prefix, 0)
  out.writeBigUInt64BE(BigInt.asUintN(64, counter), NONCE_PREFIX_BYTES)

  return out
}

/** AES-256-GCM; заголовок кадра - дополнительные данные. Выход - шифртекст и тег, как у WebCrypto. */
export const seal = (
  key: Uint8Array,
  prefix: Uint8Array,
  counter: bigint,
  header: Uint8Array,
  body: Uint8Array,
): Buffer => {
  const cipher = createCipheriv('aes-256-gcm', key, nonce(prefix, counter), {
    authTagLength: TAG_BYTES,
  })

  cipher.setAAD(header)

  return Buffer.concat([cipher.update(body), cipher.final(), cipher.getAuthTag()])
}

/** Открыть тело или null: не открылось - отозванное устройство или кадр правили в пути. */
export const open = (
  key: Uint8Array,
  prefix: Uint8Array,
  counter: bigint,
  header: Uint8Array,
  sealed: Uint8Array,
): Buffer | null => {
  if (sealed.length < TAG_BYTES || counter < 0n) return null

  try {
    const decipher = createDecipheriv('aes-256-gcm', key, nonce(prefix, counter), {
      authTagLength: TAG_BYTES,
    })

    decipher.setAAD(header)
    decipher.setAuthTag(sealed.subarray(sealed.length - TAG_BYTES))

    return Buffer.concat([
      decipher.update(sealed.subarray(0, sealed.length - TAG_BYTES)),
      decipher.final(),
    ])
  } catch {
    return null
  }
}

/**
 * Отпечаток ключа, как его показывают оба экрана: первые 8 байт SHA-256 от SPKI,
 * четыре группы по четыре знака. Сравнивают глазами, поэтому коротко.
 */
export const fingerprint = (publicKeySpki: string): string =>
  sha256(Buffer.from(publicKeySpki, 'base64'))
    .subarray(0, 8)
    .toString('hex')
    .toUpperCase()
    .replace(/(.{4})(?!$)/g, '$1 ')

/** Сравнение секретов за постоянное время. */
export const sameBytes = (first: Uint8Array, second: Uint8Array): boolean =>
  first.length === second.length && timingSafeEqual(first, second)
