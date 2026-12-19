/**
 * Ссылки Codex на файлы в ответе (ADR 0250): по своим указаниям (книги, документы, PDF) Codex
 * пишет файл не именем, а директивой `:codex-file-citation{path="…" purpose="output"}` - её
 * рисует только его собственное приложение, а в ленте она стояла сырым текстом. Лента получает
 * вместо неё ссылку Markdown на файл: подпись - имя файла (и место в нём), адрес - путь, нажатие
 * открывает файл в IDE.
 */

/** Готовая директива: имя и атрибуты в фигурных скобках, в одну строку. */
const CITATION = /:codex-file-citation\{([^{}\n]*)\}/g

/** Директива, которую поток ещё не дописал, - в самом конце текста. */
const UNFINISHED = /:codex-file-citation(?:\{[^{}\n]*)?$/

/** Атрибут директивы: `имя="значение"` (с экранированными кавычками) или `имя=значение`. */
const ATTRIBUTE = /([A-Za-z_][\w-]*)=(?:"((?:[^"\\]|\\.)*)"|([^\s"]+))/g

/** Знаки, которые в подписи ссылки Markdown что-то значат. */
const LABEL_SPECIAL = /[[\]\\`*_]/g

/** Атрибуты директивы по имени; значение в кавычках - без экранирования. */
const attributesOf = (body: string): Map<string, string> => {
  const attributes = new Map<string, string>()

  for (const [, name = '', quoted, bare] of body.matchAll(ATTRIBUTE)) {
    attributes.set(name, quoted === undefined ? (bare ?? '') : quoted.replace(/\\(.)/g, '$1'))
  }

  return attributes
}

/** Имя файла из пути: последний кусок после слеша любого вида. */
const fileName = (path: string): string => path.split(/[\\/]/).filter(Boolean).at(-1) ?? path

/**
 * Место в файле словами модели: лист и ячейка книги (`Revenue Model!C27`), страница документа.
 * Нет - пусто.
 */
const placeOf = (attributes: Map<string, string>): string => {
  const sheet = attributes.get('sheet') ?? ''
  const range = attributes.get('range') ?? ''
  const page = attributes.get('page_number') ?? attributes.get('page') ?? ''

  if (sheet || range) return [sheet, range].filter(Boolean).join('!')

  return page ? `p. ${page}` : ''
}

/** Одна директива ссылкой Markdown; без пути - ничего (ссылаться не на что). */
const linkOf = (body: string): string => {
  const attributes = attributesOf(body)
  const path = attributes.get('path')?.trim() ?? ''

  if (!path || /[\n<>]/.test(path)) return ''

  const label = [fileName(path), placeOf(attributes)].filter(Boolean).join(' · ')

  return `[${label.replace(LABEL_SPECIAL, '\\$&')}](<${path}>)`
}

/**
 * Текст ответа Codex для ленты: директивы ссылок на файлы - ссылками Markdown. Пока ответ идёт
 * (streaming), недописанная директива в конце прячется: иначе на секунду мелькал бы сырой кусок.
 */
export const withCitationLinks = (text: string, streaming: boolean): string => {
  if (!text.includes(':codex-file-citation')) return text

  const linked = text.replace(CITATION, (_, body: string) => linkOf(body))

  return streaming ? linked.replace(UNFINISHED, '') : linked
}
