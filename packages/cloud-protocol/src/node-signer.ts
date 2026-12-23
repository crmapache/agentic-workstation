import { sign, createHash, randomBytes } from 'node:crypto'

import type { CloudAccount } from './node-account.ts'
import { signingText, CLOUD_HEADERS, deviceSigningText } from './signing.ts'

/** Чем подписывают: открытый ключ и закрытый. Аккаунт и устройство подписывают одинаково. */
export type SigningPair = Pick<CloudAccount, 'publicKey' | 'signingKey'>

/**
 * Заголовки подписанного запроса к облаку: ключ, время, разовое число и подпись текста из
 * signingText. host - `host` адреса облака (`new URL(base).host`: с портом, если он не
 * стандартный), path - путь с запросом, ровно как уходит в адрес. Тело - текст JSON или байты
 * части файла (ADR 0236): отпечаток считается по тем же байтам, что уходят в сеть.
 */
export const signedHeaders = (
  account: SigningPair,
  request: { method: string; host: string; path: string; body: string | Buffer },
  now: number = Date.now(),
  /** Ключ этого компьютера: сервер отличает им компьютеры одного аккаунта. */
  device?: SigningPair,
): Record<string, string> => {
  const time = String(now)
  const nonce = randomBytes(18).toString('base64url')
  const text = signingText({
    method: request.method,
    host: request.host,
    path: request.path,
    time,
    nonce,
    bodyHash: createHash('sha256').update(request.body).digest('hex'),
  })

  const deviceHeaders: Record<string, string> = device
    ? {
        [CLOUD_HEADERS.device]: device.publicKey,
        [CLOUD_HEADERS.deviceSignature]: sign(
          null,
          Buffer.from(deviceSigningText(account.publicKey, text)),
          device.signingKey,
        ).toString('base64url'),
      }
    : {}

  return {
    ...deviceHeaders,
    [CLOUD_HEADERS.key]: account.publicKey,
    [CLOUD_HEADERS.time]: time,
    [CLOUD_HEADERS.nonce]: nonce,
    [CLOUD_HEADERS.signature]: sign(null, Buffer.from(text), account.signingKey).toString(
      'base64url',
    ),
  }
}
