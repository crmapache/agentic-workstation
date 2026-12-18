/**
 * Сверка текста сообщения перед отправкой (ADR 0240) - общее у Browser и Computer Use: поле
 * должно держать ровно тот текст, который одобрил человек, знак в знак. Чистые функции - держит
 * тест.
 */

/**
 * Невидимые знаки, которые редакторы ставят сами (пустой пробел нулевой ширины, разрыв слова,
 * метка порядка байтов): адресат их не видит. Соединитель U+200D не трогаем - он склеивает эмодзи
 * в один знак, и без него адресат увидел бы другое.
 */
const INVISIBLE = /[\u200B\u2060\uFEFF]/g

/** Неразрывные пробелы: редактор ставит их вместо обычных на краях слов, глазами - тот же пробел. */
const HARD_SPACES = /[\u00A0\u2007\u202F]/g

/**
 * Текст для сравнения: переводы строк одного вида, невидимые знаки убраны, неразрывный пробел -
 * обычный, пробелы в конце строк и пустые строки в конце текста не считаются (адресат их не видит,
 * а редакторы ставят их по-разному). Всё остальное - знак в знак: регистр, пунктуация, пробелы
 * внутри строки, пустые строки между абзацами.
 */
export const normalizeMessage = (text: string): string =>
  text
    .replace(/\r\n?/g, '\n')
    .replace(INVISIBLE, '')
    .replace(HARD_SPACES, ' ')
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/, ''))
    .join('\n')
    .replace(/\n+$/, '')

/** Сколько знаков вокруг расхождения показать модели с каждой стороны. */
const CONTEXT = 24

/** Строка и колонка знака по его месту в тексте - с единицы, как их считает человек. */
const placeOf = (text: string, index: number) => {
  const before = text.slice(0, index).split('\n')

  return { line: before.length, column: (before.at(-1)?.length ?? 0) + 1 }
}

/** Кусок вокруг места - в кавычках JSON: перевод строки и пробелы на краях видны как есть. */
const around = (text: string, index: number): string => {
  const start = Math.max(0, index - CONTEXT)
  const end = Math.min(text.length, index + CONTEXT)

  return `${start > 0 ? '…' : ''}${JSON.stringify(text.slice(start, end))}${end < text.length ? '…' : ''}`
}

/**
 * Чем текст поля отличается от одобренного; совпадает - null. Ответ - место первого расхождения
 * (строка и знак) и оба текста вокруг него: модель видит, что поправить, не сравнивая на глаз.
 */
export const textMismatch = (approved: string, field: string): string | null => {
  const wanted = normalizeMessage(approved)
  const actual = normalizeMessage(field)

  if (wanted === actual) return null

  if (!actual) return 'The message field is empty: there is nothing to send.'

  let index = 0

  while (index < wanted.length && index < actual.length && wanted[index] === actual[index]) {
    index += 1
  }

  const { line, column } = placeOf(actual, index)

  return [
    `The message field does not hold the approved text: they differ from line ${line}, character ${column}.`,
    `Approved: ${around(wanted, index)}`,
    `Field: ${around(actual, index)}`,
    `(Approved text: ${wanted.length} characters, field: ${actual.length}.)`,
  ].join('\n')
}
