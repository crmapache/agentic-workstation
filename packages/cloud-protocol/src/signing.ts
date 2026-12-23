/**
 * Подпись запросов к облаку (ADR 0102). Личность - ключ Ed25519, выведенный из ключа аккаунта:
 * любая IDE с тем же ключом аккаунта подписывает тем же ключом и видит те же записи. Сервер
 * проверяет подпись, свежесть и одноразовость; метка текста своя у облака: подпись, сделанная
 * для другого сервиса тем же ключом, облаку не подходит.
 */

export const CLOUD_HEADERS = {
  key: 'x-aw-key',
  time: 'x-aw-time',
  nonce: 'x-aw-nonce',
  signature: 'x-aw-signature',
  /** Ключ устройства и его подпись под тем же запросом (ADR 0276); у прежних версий IDE их нет. */
  device: 'x-aw-device',
  deviceSignature: 'x-aw-device-signature',
} as const

/** Насколько часы IDE и сервера могут расходиться. */
export const SIGNATURE_WINDOW_MS = 5 * 60 * 1000

/**
 * Что подписывается: метод, хост, путь с запросом, время, разовое число и отпечаток тела (hex
 * sha256). Хост - ровно `host` адреса, куда IDE шлёт запрос (с портом, если он не стандартный),
 * в нижнем регистре: запрос, перехваченный по дороге к одному облаку (своему серверу проверки,
 * зеркалу), не подойдёт другому с тем же аккаунтом.
 */
export const signingText = (parts: {
  method: string
  host: string
  path: string
  time: string
  nonce: string
  bodyHash: string
}): string =>
  [
    'aw-cloud/v1',
    parts.method.toUpperCase(),
    parts.host.toLowerCase(),
    parts.path,
    parts.time,
    parts.nonce,
    parts.bodyHash,
  ].join('\n')

/**
 * Что подписывает устройство: тот же текст запроса и ключ аккаунта под своей меткой. Подпись
 * устройства без запроса или под другим аккаунтом не годится.
 */
export const deviceSigningText = (account: string, requestText: string): string =>
  ['aw-cloud-device/v1', account, requestText].join('\n')

/** Публичный ключ - 32 байта Ed25519 в base64url: 43 знака. */
export const PUBLIC_KEY = /^[A-Za-z0-9_-]{43}$/

/** Разовое число запроса. */
export const NONCE = /^[A-Za-z0-9_-]{16,64}$/

/** Время подписи - миллисекунды Unix десятичными цифрами. */
export const TIME = /^\d{1,16}$/

/** Подпись Ed25519 - 64 байта в base64url: 86 знаков. */
export const SIGNATURE = /^[A-Za-z0-9_-]{86}$/
