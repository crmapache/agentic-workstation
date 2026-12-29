import { createHash, randomBytes } from 'node:crypto'

import type { ProviderId } from '@shared/providers'
import { PROVIDER_IDS } from '@shared/providers'

import { encodeAddress } from '../../remote/wire/frame'

/** По началу строки видно, что это за ключ: и человеку, и полю, куда его вставляют. */
export const SHARE_KEY_PREFIX = 'awshare_'

const VERSION = 1

const ID_BYTES = 16

const ADDRESS_BYTES = 16

const SECRET_BYTES = 32

const CHECK_BYTES = 4

/** Номер провайдера в ключе. Ключи живут у людей годами: номер не меняется и не переиспользуется. */
const PROVIDER_CODES: Record<ProviderId, number> = {
  claude: 1,
  codex: 2,
  antigravity: 3,
  kimi: 4,
  opencode: 5,
}

/** Версия и провайдер. */
const HEAD_BYTES = 2

const KEY_BYTES = HEAD_BYTES + ID_BYTES + ADDRESS_BYTES + SECRET_BYTES + CHECK_BYTES

/**
 * Ключ, которым хозяин делится: чей это провайдер, какой он, где искать хозяина на релее и общий
 * секрет. Провайдер - в самом ключе: IDE гостя ставит аккаунт в нужную панель, и когда хозяин спит.
 */
export type ShareKey = { provider: ProviderId; id: string; host: string; secret: Buffer }

/** Почему строка - не ключ: broken - обрезана или с опечаткой, newer - от более новой IDE. */
export type ShareKeyFault = 'not-a-key' | 'broken' | 'newer'

const checkOf = (body: Uint8Array): Buffer =>
  createHash('sha256').update(body).digest().subarray(0, CHECK_BYTES)

export const newShareKey = (provider: ProviderId, host: string): ShareKey => ({
  provider,
  id: randomBytes(ID_BYTES).toString('base64url'),
  host,
  secret: randomBytes(SECRET_BYTES),
})

export const formatShareKey = (key: ShareKey): string => {
  const body = Buffer.concat([
    Buffer.from([VERSION, PROVIDER_CODES[key.provider]]),
    Buffer.from(key.id, 'base64url'),
    Buffer.from(key.host, 'base64url'),
    key.secret,
  ])

  return `${SHARE_KEY_PREFIX}${Buffer.concat([body, checkOf(body)]).toString('base64url')}`
}

/**
 * Разобрать вставленное. Пробелы и переводы строк внутри убираются: мессенджер переносит длинную
 * строку. Контрольная сумма ловит обрезанный ключ сразу, а не ответом «хозяин не пустил». Адреса
 * релея в ключе нет: он у IDE один, и чужой ключ не должен уводить её на другой сервер.
 */
export const parseShareKey = (text: string): ShareKey | ShareKeyFault => {
  const compact = text.replace(/\s+/g, '')

  if (!compact.startsWith(SHARE_KEY_PREFIX)) return 'not-a-key'

  const encoded = compact.slice(SHARE_KEY_PREFIX.length)

  if (!/^[A-Za-z0-9_-]+$/.test(encoded)) return 'broken'

  const bytes = Buffer.from(encoded, 'base64url')

  const body = bytes.subarray(0, -CHECK_BYTES)

  // Сумма - в конце ключа любой версии: сначала цел ли он, потом понимает ли его эта IDE.
  if (body.length === 0 || !checkOf(body).equals(bytes.subarray(-CHECK_BYTES))) return 'broken'
  if ((body[0] ?? 0) > VERSION) return 'newer'
  if (body[0] !== VERSION || bytes.length !== KEY_BYTES) return 'broken'

  const provider = PROVIDER_IDS.find((id) => PROVIDER_CODES[id] === body[1])

  // Сумма сошлась, а провайдер незнаком: его завели в IDE новее этой.
  if (!provider) return 'newer'

  const hostAt = HEAD_BYTES + ID_BYTES
  const secretAt = hostAt + ADDRESS_BYTES

  return {
    provider,
    id: body.subarray(HEAD_BYTES, hostAt).toString('base64url'),
    host: encodeAddress(body.subarray(hostAt, secretAt)),
    secret: Buffer.from(body.subarray(secretAt)),
  }
}
