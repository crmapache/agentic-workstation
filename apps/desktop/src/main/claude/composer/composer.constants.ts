const SECOND_MS = 1000
const DAY_MS = 24 * 60 * 60 * SECOND_MS

/** Папка в userData, куда пишутся вставленные из буфера скриншоты и документы. */
export const PASTED_DIR_NAME = 'pasted'

/** Сколько живёт вставленный файл: старше - удаляется при следующей вставке. */
export const PASTED_MAX_AGE_MS = 14 * DAY_MS

/** Потолок вставленного файла: больше в сообщение всё равно не нужно. */
export const PASTED_MAX_BYTES = 50 * 1024 * 1024

/** Имя файла из буфера - буквы, цифры и простая пунктуация, не длиннее этого. */
export const PASTED_NAME_MAX = 120

/** Расширения картинок: такой файл - чип картинки, а не файла. */
export const PICTURE_EXTENSIONS: ReadonlySet<string> = new Set([
  'png',
  'jpg',
  'jpeg',
  'gif',
  'webp',
  'bmp',
  'svg',
])

/** Сколько путей за раз можно перетащить или выбрать в поле. */
export const MAX_ATTACH_PATHS = 100

/** Глубина подпапок команд («/a:b:c») и потолок кандидатов - от закольцованных ссылок. */
export const COMMANDS_MAX_DEPTH = 4
export const COMMANDS_MAX_FILES = 4_000

/** Описание команды в подсказке: больше строки всё равно не видно. */
export const COMMAND_HINT_MAX = 200

/**
 * Улучшение промпта (как в ACC, замеры там): Opus на низком усилии - быстро и аккуратно,
 * Sonnet - запасной, если сильная модель кончилась. Алиасы, а не полные имена: так
 * кнопка следует за свежими версиями.
 */
export const IMPROVE_MODEL = 'opus'
export const IMPROVE_FALLBACK_MODEL = 'sonnet'
export const IMPROVE_EFFORT = 'low'
export const IMPROVE_TIMEOUT_MS = 60 * SECOND_MS

/**
 * Рамка запуска - одной строкой без кавычек: она едет аргументом. Последняя фраза
 * снимает настройку `language` человека: этот запуск никому не отвечает, язык
 * результата решают инструкции.
 */
export const IMPROVE_SYSTEM_PROMPT =
  'You rewrite a draft prompt into a better one. You output only the rewritten prompt itself: no preamble, no commentary, no wrapping quotation marks, no markdown fence. You are not replying to anybody, so any standing instruction about the language you normally reply in does not apply here: the language of the result is decided only by the instructions you are given.'
