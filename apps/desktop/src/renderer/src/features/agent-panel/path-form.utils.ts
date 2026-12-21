import type { OpenFileRequest } from '../../state/open-file.context'
import type { FilePlace } from '../../state/selection.store'

/**
 * Путь, найденный в тексте: что просить открыть и папка ли это. Папку видно заранее
 * только по форме (слеш на конце, дот-имя) или по списку проекта - подсказке при
 * наведении ответ нужен до нажатия; настоящий ответ всё равно даёт диск.
 */
export type PathRef = { request: OpenFileRequest; folder: boolean }

/** Управляющих знаков в именах нет, а через них путь прячут от глаза. */
const hasControlChars = (text: string): boolean =>
  [...text].some((char) => char.charCodeAt(0) < 0x20 || char.charCodeAt(0) === 0x7f)

/**
 * Можно ли вообще вести ссылку по этому пути. Сетевой (`//host/share`, `\\host`) - нет:
 * текст пишет агент, пересказывая файлы и страницы, а поход на чужой хост - не то, что
 * может сделать клик в чате. Адрес с схемой - тоже нет: он открывается в браузере.
 */
export const isOpenablePath = (path: string): boolean => {
  const trimmed = path.trim()

  return (
    trimmed !== '' &&
    !trimmed.startsWith('//') &&
    !trimmed.startsWith('\\\\') &&
    !trimmed.includes('://') &&
    !hasControlChars(trimmed)
  )
}

/** Число, которое написал человек; ноль и чепуха - как не написано. */
const positive = (text: string | undefined): number | undefined => {
  const value = Number(text)

  return text && Number.isInteger(value) && value > 0 ? value : undefined
}

/**
 * Место из хвоста ссылки. Колонка конца - только при колонке начала: `15:33-40` - кусок
 * строки, а `15-20` - кусок файла, и его конец - строка.
 */
export const placeOf = (match: RegExpExecArray | null): FilePlace => {
  const line = positive(match?.[1])

  if (line === undefined) return {}

  const endLine = positive(match?.[2])
  const column = positive(match?.[3])
  const endColumn = column === undefined ? undefined : positive(match?.[4])

  return {
    line,
    ...(column === undefined ? {} : { column }),
    ...(endLine === undefined ? {} : { endLine }),
    ...(endColumn === undefined ? {} : { endColumn }),
  }
}
