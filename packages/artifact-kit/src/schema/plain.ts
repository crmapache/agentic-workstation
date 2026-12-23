/**
 * То из схемы, что нужно и самой странице: без zod, чтобы он не ехал в браузер гостя.
 */
export const TONES = ['good', 'warn', 'bad', 'info', 'own', 'plain'] as const
export type Tone = (typeof TONES)[number]

/**
 * Адрес файла внутри артефакта. Агент пишет путь к файлу на диске, IDE кладёт файл в артефакт и
 * меняет путь на `asset:<отпечаток>`: на странице остаются только такие адреса.
 */
export const ASSET = /^asset:[0-9a-f]{64}$/

/** Адрес ссылки: наружу - только http(s) и почта, внутри - на раздел страницы. */
export const LINK = /^(https?:\/\/[^\s"<>]+|mailto:[^\s"<>]+|#[\w-]+)$/i

const SHOWN_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'image/avif',
  'image/svg+xml',
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'audio/mpeg',
  'audio/mp4',
  'audio/ogg',
  'audio/wav',
  'audio/webm',
  'audio/flac',
  'audio/aac',
])

/**
 * Каким типом отдавать файл страницы. Тип пишет тот, кто сохранял страницу, поэтому показывается только
 * известное: `text/html` стал бы чужой страницей на нашем адресе, `text/javascript` - скриптом. Остальное
 * браузер скачивает.
 */
export const servedType = (type: string): { type: string; isShown: boolean } =>
  SHOWN_TYPES.has(type)
    ? { type, isShown: true }
    : { type: 'application/octet-stream', isShown: false }

/** Строка без разметки: названию окна, имени файла и списку разметка не нужна. */
export const plainText = (text: string): string =>
  text
    .replace(/\[([^\]\n]+)\]\([^)\s]+\)/g, '$1')
    .replace(/\[\^\d{1,2}\]/g, '')
    .replace(/\*\*|==|`/g, '')
    .trim()

/** Вид страницы: подпись и значок на шапке. article - текст, который читают подряд. */
export const KINDS = [
  'report',
  'plan',
  'explainer',
  'article',
  'notes',
  'design',
  'trip',
  'reference',
] as const
export type Kind = (typeof KINDS)[number]

export const PALETTES = ['lavender', 'sky', 'sage', 'peach', 'rose', 'butter', 'mix'] as const
export type Palette = (typeof PALETTES)[number]

/** Язык содержания: от него слова самого кита («всего», «сегодня»), числа и даты. */
export const LANGS = [
  'en',
  'es',
  'pt',
  'fr',
  'de',
  'it',
  'pl',
  'uk',
  'ru',
  'tr',
  'ar',
  'hi',
  'id',
  'ja',
  'ko',
  'zh',
] as const
export type Lang = (typeof LANGS)[number]
