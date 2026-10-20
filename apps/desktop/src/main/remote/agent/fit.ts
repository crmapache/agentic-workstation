import { PROTOCOL_VERSION } from '../bridge/inventory'
import { HEADER_BYTES } from '../wire/frame'

/** Сколько тела влезает в кадр релея: потолок минус заголовок и тег печати. */
export const FRAME_BODY_BYTES = 256 * 1024 - HEADER_BYTES - 16

/** Как коротко резать длинный текст внутри переросшего сообщения - по очереди. */
const STRING_LIMITS = [8 * 1024, 1024]

/** Подпись обрезки - своя: режет дорога до телефона, а в IDE всё целиком. */
const PHONE_NOTE =
  '\n… [not shown on the phone: the message is too big, the full text is in the IDE]'

/** Конверт события проекта для телефона - как RelayClient.envelope в ACC. */
export const eventEnvelope = (projectKey: string, message: string): Buffer =>
  Buffer.from(
    `{"p":${PROTOCOL_VERSION},"k":"event","pj":${JSON.stringify(projectKey)},"b":${message}}`,
    'utf8',
  )

const cutStrings = (value: unknown, limit: number): unknown => {
  if (typeof value === 'string')
    return value.length > limit ? `${value.slice(0, limit)}${PHONE_NOTE}` : value
  if (Array.isArray(value)) return value.map((item) => cutStrings(item, limit))

  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, cutStrings(item, limit)]),
    )
  }

  return value
}

/**
 * Сообщение телом кадра; не влезает - длинные строки внутри режутся (сначала до 8 КБ,
 * потом до 1 КБ) и это сказано в тексте, а не пропадает молча. null - не влезает и так:
 * переросший кадр релей не обрезает, а выбрасывает вместе с соединением.
 */
export const fitted = (projectKey: string, message: string): Buffer | null => {
  const whole = eventEnvelope(projectKey, message)

  if (whole.length <= FRAME_BODY_BYTES) return whole

  let parsed: unknown

  try {
    parsed = JSON.parse(message)
  } catch {
    return null
  }

  for (const limit of STRING_LIMITS) {
    const shorter = eventEnvelope(projectKey, JSON.stringify(cutStrings(parsed, limit)))

    if (shorter.length <= FRAME_BODY_BYTES) return shorter
  }

  console.warn(
    `[remote] сообщение в ${whole.length} байт не влезает в кадр и урезанным - выброшено`,
  )

  return null
}
