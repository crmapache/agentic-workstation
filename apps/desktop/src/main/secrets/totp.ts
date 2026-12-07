import { createHmac } from 'node:crypto'

/**
 * Коды 2FA (TOTP, RFC 6238) записи хранилища: ключ - как его дают сайты, строкой base32 или
 * ссылкой otpauth://. Код считает главный процесс в момент подстановки: ни окно, ни ИИ ключа
 * не видят.
 */

export type TotpKey = {
  secret: Buffer
  digits: number
  period: number
  algorithm: 'sha1' | 'sha256' | 'sha512'
}

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

/** base32 без регистра, пробелов и хвоста «=»; кривой - null. */
const fromBase32 = (text: string): Buffer | null => {
  const clean = text.replace(/[\s-]/g, '').replace(/=+$/, '').toUpperCase()

  if (!clean || /[^A-Z2-7]/.test(clean)) return null

  const bytes: number[] = []
  let bits = 0
  let value = 0

  for (const char of clean) {
    value = (value << 5) | BASE32.indexOf(char)
    bits += 5

    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff)
      bits -= 8
    }
  }

  return bytes.length ? Buffer.from(bytes) : null
}

const ALGORITHMS: Record<string, TotpKey['algorithm']> = {
  SHA1: 'sha1',
  SHA256: 'sha256',
  SHA512: 'sha512',
}

/** Ключ из строки записи: base32 или otpauth://totp/...; не ключ - null. */
export const parseTotp = (text: string): TotpKey | null => {
  const trimmed = text.trim()

  if (!trimmed.toLowerCase().startsWith('otpauth://')) {
    const secret = fromBase32(trimmed)

    return secret ? { secret, digits: 6, period: 30, algorithm: 'sha1' } : null
  }

  try {
    const url = new URL(trimmed)

    if (url.host.toLowerCase() !== 'totp') return null

    const secret = fromBase32(url.searchParams.get('secret') ?? '')
    const digits = Number(url.searchParams.get('digits') ?? 6)
    const period = Number(url.searchParams.get('period') ?? 30)
    const algorithm = ALGORITHMS[(url.searchParams.get('algorithm') ?? 'SHA1').toUpperCase()]

    if (!secret || !algorithm || ![6, 7, 8].includes(digits)) return null
    if (!Number.isInteger(period) || period < 10 || period > 300) return null

    return { secret, digits, period, algorithm }
  } catch {
    return null
  }
}

/** Код на момент now и до какого момента он верен. */
export const totpCode = (key: TotpKey, now: number): { code: string; validUntil: number } => {
  const step = Math.floor(now / 1000 / key.period)
  const counter = Buffer.alloc(8)

  counter.writeBigUInt64BE(BigInt(step))

  const hmac = createHmac(key.algorithm, key.secret).update(counter).digest()
  const offset = (hmac[hmac.length - 1] ?? 0) & 0x0f
  const binary = hmac.readUInt32BE(offset) & 0x7fffffff
  const code = String(binary % 10 ** key.digits).padStart(key.digits, '0')

  return { code, validUntil: (step + 1) * key.period * 1000 }
}
