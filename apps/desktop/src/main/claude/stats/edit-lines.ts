import { createHash } from 'node:crypto'
import { basename } from 'node:path'

/** Сколько строк правка добавила и убрала. */
export type LineChange = { added: number; removed: number }

/**
 * Строки правки по старому и новому тексту: совпадающие голова и хвост отрезаются, остальное
 * - добавлено и убрано. Диффа в потоке нет - инструмент шлёт старый кусок и новый.
 */
export const editLines = (before: string, after: string): LineChange => {
  const old = before.split('\n')
  const next = after.split('\n')
  let head = 0

  while (head < old.length && head < next.length && old[head] === next[head]) head += 1

  let tail = 0

  while (
    tail < old.length - head &&
    tail < next.length - head &&
    old[old.length - 1 - tail] === next[next.length - 1 - tail]
  ) {
    tail += 1
  }

  return { added: next.length - head - tail, removed: old.length - head - tail }
}

/** Файл, записанный целиком: каждая строка новая; перевод строки в конце - не лишняя строка. */
export const writtenLines = (content: string): number => {
  const trimmed = content.replace(/\n+$/, '')

  return trimmed === '' ? 0 : trimmed.split('\n').length
}

const TEST_NAME = /(^|[._-])(test|tests|spec|specs)([._-]|$)|_test\.|\.test\.|\.spec\.|test_/

const TEST_DIRECTORIES = new Set(['test', 'tests', '__tests__', 'spec', 'specs', 'e2e', 'testing'])

/**
 * Тест ли это: так говорит имя файла или папка. Соглашения нескольких языков сразу -
 * проекты человека не на одном языке.
 */
export const isTestPath = (path: string): boolean => {
  const normalized = path.replaceAll('\\', '/').toLowerCase()

  if (TEST_NAME.test(basename(normalized))) return true

  return normalized
    .split('/')
    .slice(0, -1)
    .some((part) => TEST_DIRECTORIES.has(part))
}

const digest = (text: string) => createHash('sha256').update(text).digest('base64url')

/** Имя проекта в книге: тот же путь - тот же ключ, а о пути ключ ничего не говорит. */
export const projectKeyOf = (path: string): string => `p-${digest(path).slice(0, 16)}`

/** Имя файла в дне книги: 12 знаков хэша - различить файлы дня хватает, путь не виден. */
export const fileKeyOf = (path: string): string => digest(path).slice(0, 12)

/** Папка транскриптов в книге - хэш пути. */
export const homeKeyOf = (path: string): string => `h-${digest(path).slice(0, 12)}`
