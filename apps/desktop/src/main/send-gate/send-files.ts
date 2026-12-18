import { basename } from 'node:path'

/**
 * Вложения сообщения перед отправкой (ADR 0240): рядом с полем должны стоять ровно те файлы,
 * которые одобрил человек, - ни один не пропал, лишнего нет. Видно их по именам, которые сайт или
 * приложение пишет у вложения (текст, подпись кнопки «убрать», всплывающая подсказка). Чистые
 * функции - держит тест.
 */

/** Расширения, по которым в тексте узнаётся имя файла. */
const EXTENSIONS = [
  'pdf doc docx odt rtf txt md pages xls xlsx ods csv numbers ppt pptx odp key',
  'png jpg jpeg gif webp heic heif svg bmp tif tiff psd ai fig sketch',
  'mp4 mov m4v avi mkv webm mp3 m4a wav ogg opus flac aac',
  'zip rar 7z tar gz tgz json xml html htm log ics vcf eml dmg exe msi apk',
]
  .join(' ')
  .split(' ')

/**
 * Имя файла в тексте: до 180 знаков без разделителей пути и перевода строки и расширение из списка,
 * за которым не идёт буква или цифра. Ленивое начало берёт и слова перед именем («Remove
 * report.pdf») - сверка смотрит на конец.
 */
const FILE_NAME = new RegExp(
  `[^\\n\\r\\t\\\\/:*?"<>|]{1,180}?\\.(?:${EXTENSIONS.join('|')})(?![\\p{L}\\p{N}])`,
  'giu',
)

/** Имена файлов в тексте области вложений - как их показал сайт (с возможными словами перед). */
export const fileNamesIn = (text: string): string[] =>
  [...text.matchAll(FILE_NAME)].map((match) => match[0].replace(/\s+/g, ' ').trim())

const folded = (name: string) => name.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim()

/** Имя файла одобренного вложения: из пути - последняя часть, иначе как есть. */
export const attachmentName = (file: string): string => basename(file.trim()) || file.trim()

/**
 * Подходит ли показанное имя под одобренное: показанное кончается им (сайт пишет слова перед
 * именем, «Remove report.pdf») - на границе слова, чтобы «old-report.pdf» не сошёл за «report.pdf».
 */
const shows = (shown: string, name: string): boolean => {
  const text = folded(shown)
  const wanted = folded(name)

  if (text === wanted) return true

  return text.endsWith(wanted) && /[\s"'«([]$/u.test(text.slice(0, text.length - wanted.length))
}

export type AttachmentCheck = { missing: string[]; extra: string[] }

/**
 * Что не так с вложениями: каких одобренных имён не видно и какие показанные не одобрены.
 * Одно имя на экране встречается несколько раз (текст и подсказка) - лишним оно от этого не
 * становится.
 */
export const checkAttachments = (
  approved: readonly string[],
  shownNames: readonly string[],
): AttachmentCheck => {
  const names = approved.map(attachmentName)

  return {
    missing: names.filter((name) => !shownNames.some((shown) => shows(shown, name))),
    extra: [
      ...new Set(
        shownNames.filter((shown) => !names.some((name) => shows(shown, name))).map(folded),
      ),
    ],
  }
}

/** Отказ по вложениям словами модели; всё сходится - null. */
export const attachmentsRefusal = (check: AttachmentCheck, unnamed: number): string | null => {
  const lines: string[] = []

  if (check.missing.length) {
    lines.push(
      `Not shown as attached next to the field: ${check.missing.join(', ')}.${
        unnamed > 0
          ? ` The field area has ${unnamed} attachment preview(s) without a file name, so the IDE can't tell which files they are.`
          : ''
      }`,
    )
  }

  if (check.extra.length) {
    lines.push(
      `Also attached, but not in the approved list: ${check.extra.join(', ')}. Remove it, or list it in files if the user approved it.`,
    )
  }

  return lines.length ? lines.join('\n') : null
}
