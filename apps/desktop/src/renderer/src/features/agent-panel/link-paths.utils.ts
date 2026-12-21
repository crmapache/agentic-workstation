import type { PathRef } from './path-form.utils'
import { placeOf, isOpenablePath } from './path-form.utils'
import { DRIVE_PREFIX, PLACE_SUFFIX } from './paths.constants'

/**
 * Место якорем, как пишут ссылки на код: `#L12`, `#L12-L20`, `#L12-20`. Группы - те же, что у
 * PLACE_SUFFIX (строка и конец строк), поэтому место читает тот же placeOf.
 */
const LINE_ANCHOR = /#L(\d+)(?:-L?(\d+))?$/

/**
 * Чего не бывает в пути из адреса ссылки. Пробел - бывает: границы адреса у ссылки заданы
 * разметкой, а не догадкой по тексту, как у пути в прозе.
 */
const FORBIDDEN_IN_LINK_PATH = /[*?"<>|]/

/**
 * Начало адреса файла этого компьютера: `file:///…` и `file://localhost/…`. С чужим именем
 * (`file://host/share`) - сетевой путь, ссылкой он не становится (isOpenablePath).
 */
const FILE_ADDRESS = /^file:\/\/(?:localhost)?(?=\/)/i

/** «/C:/…» адреса file:// на Windows - путь с диском, черта перед ним - часть адреса. */
const SLASH_BEFORE_DRIVE = /^\/(?=[A-Za-z]:[\\/])/

export const isFileAddress = (text: string): boolean => FILE_ADDRESS.test(text)

/** Адрес как написан: `%20` и прочее - буквами; битая кодировка - как есть. */
const decoded = (address: string, decode: (address: string) => string): string => {
  try {
    return decode(address)
  } catch {
    return address
  }
}

/**
 * Путь из адреса file://. Знак «#» в нём - якорь (в имени файла он закодирован): строка кода
 * остаётся местом, раздел страницы отбрасывается - открывается сам файл.
 */
const pathOfFileAddress = (address: string): string => {
  const [written = '', ...anchor] = address.replace(FILE_ADDRESS, '').split('#')
  const path = decoded(written, decodeURIComponent).replace(SLASH_BEFORE_DRIVE, '')
  const place = `#${anchor.join('#')}`

  return LINE_ANCHOR.test(place) ? `${path}${place}` : path
}

/**
 * Путь к файлу в адресе ссылки Markdown - `[app.ts](/abs/app.ts:12)`, `[Отчёт](<~/Отчёт 1.pdf>)`,
 * `[a.ts](src/a.ts#L4-L9)` - или null: сайт, якорь страницы, почта и другие схемы, путь с
 * запрещёнными знаками. Так пишут файлы Codex и ссылки на файлы его ответов (ADR 0250); подпись
 * ссылки остаётся видимым текстом, а путь открывается в IDE.
 */
export const readLinkPath = (href: string): PathRef | null => {
  const address = href.trim()
  const raw = isFileAddress(address)
    ? pathOfFileAddress(address)
    : decoded(address, decodeURI).trim()

  if (!raw || raw.startsWith('#') || !isOpenablePath(raw)) return null

  const anchor = LINE_ANCHOR.exec(raw)
  const bare = anchor ? raw.slice(0, anchor.index) : raw
  const suffix = anchor ? null : PLACE_SUFFIX.exec(bare)
  const path = suffix ? bare.slice(0, suffix.index) : bare
  const place = placeOf(anchor ?? suffix)

  if (!path || FORBIDDEN_IN_LINK_PATH.test(path)) return null
  // Двоеточие вне буквы диска - схема (`mailto:`, `vscode:`), а не путь.
  if (path.slice(DRIVE_PREFIX.test(path) ? 2 : 0).includes(':')) return null

  return { request: { path, ...place }, folder: /[\\/]$/.test(path) }
}
