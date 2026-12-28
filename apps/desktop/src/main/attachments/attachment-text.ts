import { execFile } from 'node:child_process'
import { open } from 'node:fs/promises'
import { extname } from 'node:path'

import { SECOND_MS } from '@shared/time-units'

import { pdfText } from './attachment-pdf'

/**
 * Что можно прочесть из файла для проверки (ADR 0302): текст документа, имена внутри архива и байты,
 * в которых ищут ключи. Архивы и документы Office (это тоже архивы) читает tar системы: и на маке, и
 * на Windows это bsdtar, он знает zip, 7z и rar.
 */
export type FileText = {
  text: string
  /** Текст длиннее, чем прочитано. */
  isCut: boolean
  /** Имена внутри архива; не архив или документ Office - пусто. */
  members: string[]
  /** Содержимое архива подряд - искать в нём ключи; у остального пусто. */
  inside: string
}

/** Столько текста едет проверяющему: письмо, договор и отчёт входят целиком. */
const TEXT_MAX = 60_000

/** Сколько байтов читать у текстового файла: знак в UTF-8 - до четырёх. */
const HEAD_BYTES = TEXT_MAX * 4

const TAR_MS = 15 * SECOND_MS

/** Содержимое архива больше этого на ключи не просматривается целиком - только начало. */
const INSIDE_MAX = 16 * 1024 * 1024

const EMPTY: FileText = { text: '', isCut: false, members: [], inside: '' }

const ARCHIVES = new Set(['.zip', '.7z', '.rar', '.tar', '.tgz', '.gz', '.bz2', '.xz', '.jar'])

/** Части документа Office и OpenDocument, где лежат слова: сам текст, листы, слайды, примечания. */
const OFFICE_PARTS: Readonly<Record<string, RegExp>> = {
  '.docx': /^word\/(?:document|header\d*|footer\d*|footnotes|endnotes|comments)\.xml$/,
  '.xlsx': /^xl\/(?:workbook|sharedStrings|comments\d*|worksheets\/sheet\d+)\.xml$/,
  '.pptx': /^ppt\/(?:slides\/slide\d+|notesSlides\/notesSlide\d+|comments\/[^/]+)\.xml$/,
  '.odt': /^content\.xml$/,
  '.ods': /^content\.xml$/,
  '.odp': /^content\.xml$/,
}

/** Вывод tar; часть вывода при сбое - тоже ответ: архив мог быть больше предела. */
const tar = (args: readonly string[], maxBuffer: number): Promise<Buffer> =>
  new Promise((resolve) => {
    const child = execFile(
      'tar',
      [...args],
      { encoding: 'buffer', maxBuffer, timeout: TAR_MS, windowsHide: true },
      (_error, stdout) => resolve(stdout),
    )

    // Архив с паролем спросил бы его: отвечать некому.
    child.stdin?.end()
  })

const membersOf = async (path: string): Promise<string[]> =>
  (await tar(['-tf', path], 4 * 1024 * 1024))
    .toString('utf8')
    .split(/\r?\n/)
    .filter((name) => name && !name.endsWith('/'))

const ENTITIES: Readonly<Record<string, string>> = {
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&apos;': "'",
  '&amp;': '&',
}

/** Слова из XML документа: абзацы, строки и ячейки - с новой строки, разметки нет. */
export const wordsOfXml = (xml: string): string =>
  xml
    .replace(/<\/(?:w:p|a:p|text:p|text:h|row|si|table:table-row)>|<(?:w:br|a:br)\b[^>]*>/g, '\n')
    .replace(/<\/(?:c|w:tc|table:table-cell)>|<w:tab\b[^>]*>/g, '\t')
    .replace(/<[^>]+>/g, '')
    .replace(/&(?:lt|gt|quot|apos|amp);/g, (entity) => ENTITIES[entity] ?? entity)
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

const cut = (text: string): Pick<FileText, 'text' | 'isCut'> => ({
  text: text.slice(0, TEXT_MAX),
  isCut: text.length > TEXT_MAX,
})

const officeText = async (path: string, parts: RegExp): Promise<FileText> => {
  const names = (await membersOf(path)).filter((name) => parts.test(name))

  if (!names.length) return EMPTY

  const xml = (await tar(['-xOf', path, ...names], INSIDE_MAX)).toString('utf8')

  return { ...EMPTY, ...cut(wordsOfXml(xml)) }
}

const archiveText = async (path: string): Promise<FileText> => ({
  ...EMPTY,
  members: await membersOf(path),
  // latin1: байты как есть, без замены того, что не складывается в UTF-8.
  inside: (await tar(['-xOf', path], INSIDE_MAX)).toString('latin1'),
})

/** Начало файла, если это текст: ни нулей, ни битых последовательностей. */
const plainText = async (path: string): Promise<FileText> => {
  const file = await open(path, 'r')

  try {
    const { bytesRead, buffer } = await file.read(Buffer.alloc(HEAD_BYTES), 0, HEAD_BYTES, 0)
    const bytes = buffer.subarray(0, bytesRead)

    if (bytes.includes(0)) return EMPTY

    // stream: знак, разрезанный концом куска, - не ошибка.
    const text = new TextDecoder('utf8', { fatal: true }).decode(bytes, { stream: true })

    return { ...EMPTY, text: text.slice(0, TEXT_MAX), isCut: bytesRead === HEAD_BYTES }
  } catch {
    return EMPTY
  } finally {
    await file.close()
  }
}

/** Прочесть файл для проверки; чего прочесть нельзя (картинка, видео), - пусто, а не ошибка. */
export const readFileText = async (path: string): Promise<FileText> => {
  const extension = extname(path).toLowerCase()
  const parts = OFFICE_PARTS[extension]

  if (parts) return officeText(path, parts)
  if (ARCHIVES.has(extension)) return archiveText(path)
  if (extension === '.pdf') {
    const { text, isCut } = await pdfText(path, TEXT_MAX)

    return { ...EMPTY, text, isCut }
  }

  return plainText(path)
}
