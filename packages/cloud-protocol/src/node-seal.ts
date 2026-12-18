import { randomBytes, createCipheriv, createDecipheriv } from 'node:crypto'

import { MAX_BLOB_LENGTH } from './api.ts'

/**
 * Шифр записи облака (ADR 0102): AES-256-GCM ключом аккаунта, id записи - в доп. данных. Сервер
 * не прочтёт запись и не подменит одну другой: шифр, переложенный под чужой id, не откроется.
 * Формат blob - base64url от [версия 1 байт][nonce 12][шифр][метка 16].
 */

const VERSION = 1
const NONCE_BYTES = 12
const TAG_BYTES = 16

/**
 * Сколько байт текста (UTF-8) влезает в один шифр под потолком MAX_BLOB_LENGTH: base64url кладёт
 * 3 байта в 4 знака, а версия, nonce и метка идут сверх текста. Книга, чья запись растёт без
 * счёта (хранилище, ADR 0172), меряет запись этим числом до записи: больший шифр облако не примет,
 * и запись осталась бы только на этом компьютере.
 */
export const MAX_SEALED_TEXT_BYTES =
  Math.floor((MAX_BLOB_LENGTH * 3) / 4) - (1 + NONCE_BYTES + TAG_BYTES)

/** Запись шифром для сервера. */
export const sealRecord = (key: Buffer, id: string, text: string): string => {
  const nonce = randomBytes(NONCE_BYTES)
  const cipher = createCipheriv('aes-256-gcm', key, nonce)

  cipher.setAAD(Buffer.from(id))

  const body = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()])

  return Buffer.concat([Buffer.from([VERSION]), nonce, body, cipher.getAuthTag()]).toString(
    'base64url',
  )
}

/** Запись из шифра; null - чужой ключ, чужой id или испорченный blob. */
export const openRecord = (key: Buffer, id: string, blob: string): string | null => {
  const bytes = Buffer.from(blob, 'base64url')

  if (bytes.length < 1 + NONCE_BYTES + TAG_BYTES || bytes[0] !== VERSION) return null

  try {
    const decipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(1, 1 + NONCE_BYTES))

    decipher.setAAD(Buffer.from(id))
    decipher.setAuthTag(bytes.subarray(bytes.length - TAG_BYTES))

    return Buffer.concat([
      decipher.update(bytes.subarray(1 + NONCE_BYTES, bytes.length - TAG_BYTES)),
      decipher.final(),
    ]).toString('utf8')
  } catch {
    return null
  }
}

/**
 * Часть файла шифром (ADR 0236): тот же AES-256-GCM ключом аккаунта, id части - в доп. данных, и
 * формат - [версия][nonce 12][шифр][метка 16], только байтами, а не base64url: часть едет телом
 * запроса как есть. Часть, переложенная сервером под другой id или номер, не откроется.
 */
export const sealBytes = (key: Buffer, id: string, bytes: Buffer): Buffer => {
  const nonce = randomBytes(NONCE_BYTES)
  const cipher = createCipheriv('aes-256-gcm', key, nonce)

  cipher.setAAD(Buffer.from(id))

  const body = Buffer.concat([cipher.update(bytes), cipher.final()])

  return Buffer.concat([Buffer.from([VERSION]), nonce, body, cipher.getAuthTag()])
}

/** Байты части из шифра; null - чужой ключ, чужой id или испорченная часть. */
export const openBytes = (key: Buffer, id: string, sealed: Buffer): Buffer | null => {
  if (sealed.length < 1 + NONCE_BYTES + TAG_BYTES || sealed[0] !== VERSION) return null

  try {
    const decipher = createDecipheriv('aes-256-gcm', key, sealed.subarray(1, 1 + NONCE_BYTES))

    decipher.setAAD(Buffer.from(id))
    decipher.setAuthTag(sealed.subarray(sealed.length - TAG_BYTES))

    return Buffer.concat([
      decipher.update(sealed.subarray(1 + NONCE_BYTES, sealed.length - TAG_BYTES)),
      decipher.final(),
    ])
  } catch {
    return null
  }
}
