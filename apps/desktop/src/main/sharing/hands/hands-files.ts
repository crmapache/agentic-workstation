import { constants } from 'node:fs'
import { open, stat, mkdir, readFile, realpath } from 'node:fs/promises'
import { dirname, extname } from 'node:path'

import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'

import { HandsRefusal } from './hands-gate'

/** Строк за одно чтение и знаков в строке - как у встроенного Read. */
const READ_LINES = 2000

const LINE_CHARS = 2000

const FILE_MAX_BYTES = 20 * 1024 * 1024

const IMAGE_MAX_BYTES = 5 * 1024 * 1024

const IMAGES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
}

export const said = (text: string): CallToolResult => ({ content: [{ type: 'text', text }] })

/**
 * Что агент видел и каким: менять файл вслепую нельзя, а поменял его за это время человек или
 * команда - сначала прочитать заново. Те же правила, что у встроенных инструментов.
 */
export class SeenFiles {
  private readonly seen = new Map<string, number>()

  note(path: string, mtimeMs: number): void {
    this.seen.set(path, mtimeMs)
  }

  /** Файл записал сам агент: каким он стал, он знает. */
  async noteWritten(path: string): Promise<void> {
    this.note(path, (await stat(path)).mtimeMs)
  }

  async check(path: string): Promise<void> {
    const known = this.seen.get(path)

    if (known === undefined) throw new HandsRefusal('Read this file first, then change it.')

    if ((await stat(path)).mtimeMs !== known) {
      throw new HandsRefusal('The file has changed since you read it. Read it again first.')
    }
  }
}

/** Правки одного файла - по очереди: иначе две разом прочли бы одно и то же, и одна пропала бы. */
const lines = new Map<string, Promise<unknown>>()

const inTurn = async <T>(path: string, change: () => Promise<T>): Promise<T> => {
  const next = (lines.get(path) ?? Promise.resolve()).catch(() => undefined).then(change)

  lines.set(path, next)

  try {
    return await next
  } finally {
    if (lines.get(path) === next) lines.delete(path)
  }
}

/** Ссылка на месте файла увела бы запись наружу: путь сюда приходит уже настоящим. */
const NO_LINKS = constants.O_NOFOLLOW ?? 0

const put = async (path: string, content: string): Promise<void> => {
  await mkdir(dirname(path), { recursive: true })

  if ((await realpath(dirname(path))) !== dirname(path)) {
    throw new HandsRefusal(`The folder of ${path} has changed. Try again.`)
  }

  const flags = constants.O_WRONLY | constants.O_CREAT | constants.O_TRUNC | NO_LINKS
  const file = await open(path, flags, 0o666)

  try {
    await file.writeFile(content)
  } finally {
    await file.close()
  }
}

const infoOf = async (path: string) => {
  const info = await stat(path).catch(() => null)

  if (info?.isDirectory()) throw new HandsRefusal('This is a folder. List it with Bash.')

  return info
}

export const readForAgent = async (
  path: string,
  range: { offset?: number | undefined; limit?: number | undefined },
  seen: SeenFiles,
): Promise<CallToolResult> => {
  const info = await infoOf(path)

  if (!info) throw new HandsRefusal('File does not exist.')

  const mimeType = IMAGES[extname(path).toLowerCase()]

  if (mimeType) {
    if (info.size > IMAGE_MAX_BYTES) throw new HandsRefusal('The picture is too big to view.')

    const data = (await readFile(path)).toString('base64')

    return { content: [{ type: 'image', data, mimeType }] }
  }

  if (info.size > FILE_MAX_BYTES) throw new HandsRefusal('The file is too big. Use Bash.')

  const bytes = await readFile(path)

  if (bytes.subarray(0, 8000).includes(0)) throw new HandsRefusal('This is a binary file.')

  const rows = bytes.toString('utf8').split('\n')
  const from = Math.max(1, range.offset ?? 1)
  const shown = rows.slice(from - 1, from - 1 + Math.max(1, range.limit ?? READ_LINES))

  if (shown.length === 0) throw new HandsRefusal(`The file has only ${rows.length} lines.`)

  // Прочитанным файл считается таким, каким его показали: сведения о нём - те, что до чтения.
  seen.note(path, info.mtimeMs)

  if (bytes.length === 0) return said('The file exists but is empty.')

  return said(
    shown.map((line, index) => `${from + index}\t${line.slice(0, LINE_CHARS)}`).join('\n'),
  )
}

/** Файл до правки и после; до - null, если его не было. */
export type FileEdit = { before: string | null; after: string }

export type ChangedFile = { result: CallToolResult; edit: FileEdit }

/** Текст файла до перезаписи; большой или не текст - пусто: сравнивать построчно там нечего. */
const textBefore = async (path: string, size: number): Promise<string> => {
  if (size > FILE_MAX_BYTES) return ''

  const bytes = await readFile(path)

  return bytes.includes(0) ? '' : bytes.toString('utf8')
}

export const writeForAgent = (
  path: string,
  content: string,
  seen: SeenFiles,
): Promise<ChangedFile> =>
  inTurn(path, async () => {
    const info = await infoOf(path)
    const exists = info !== null

    if (exists) await seen.check(path)

    const before = info && (await textBefore(path, info.size))

    await put(path, content)
    await seen.noteWritten(path)

    return {
      result: said(exists ? `The file ${path} has been updated.` : `File created at ${path}.`),
      edit: { before, after: content },
    }
  })

type TextEdit = { from: string; to: string; all: boolean }

export const editForAgent = (path: string, edit: TextEdit, seen: SeenFiles): Promise<ChangedFile> =>
  inTurn(path, () => editNow(path, edit, seen))

const editNow = async (path: string, edit: TextEdit, seen: SeenFiles): Promise<ChangedFile> => {
  if (!(await infoOf(path))) throw new HandsRefusal('File does not exist.')
  if (edit.from === edit.to) throw new HandsRefusal('old_string and new_string are the same.')

  await seen.check(path)

  const text = await readFile(path, 'utf8')
  const found = edit.from === '' ? 0 : text.split(edit.from).length - 1

  if (found === 0) throw new HandsRefusal('old_string was not found in the file.')

  if (found > 1 && !edit.all) {
    throw new HandsRefusal(
      `old_string is found ${found} times. Add lines around it, or set replace_all.`,
    )
  }

  // Функцией, а не строкой: «$&» в новом тексте replace понял бы как подстановку.
  const after = edit.all
    ? text.replaceAll(edit.from, () => edit.to)
    : text.replace(edit.from, () => edit.to)

  await put(path, after)
  await seen.noteWritten(path)

  return {
    result: said(`The file ${path} has been updated.`),
    edit: { before: text, after },
  }
}
