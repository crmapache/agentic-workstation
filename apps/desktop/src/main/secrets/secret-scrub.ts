import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'

/**
 * Второй слой защиты хранилища (ADR 0168): ответ любого инструмента, прежде чем уйти модели,
 * проверяется на значения секретов - сами, в base64 и в адресе. Первый слой - ссылки: ИИ значения
 * не получает вовсе. Этот ловит то, что всплыло само: поле повторило набранное, команда напечатала
 * ключ, страница вывела пароль в ошибке.
 */

/** Значение короче этого не маскируется: «1234» нашлось бы в каждом втором ответе. */
const MIN_SCRUB_LENGTH = 6

export const SCRUB_MASK = '•••'

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** В каком виде значение может всплыть: как есть, в base64, в адресе, в строке JSON. */
const scrubForms = (value: string): string[] => {
  if (value.length < MIN_SCRUB_LENGTH) return []

  const base64 = Buffer.from(value, 'utf8').toString('base64')
  const forms = [
    value,
    base64,
    base64.replace(/=+$/, ''),
    Buffer.from(value, 'utf8').toString('base64url'),
    encodeURIComponent(value),
    JSON.stringify(value).slice(1, -1),
  ]

  return [...new Set(forms)].filter((form) => form.length >= MIN_SCRUB_LENGTH)
}

/** Одно выражение на все значения: длинные первыми, чтобы короткое не съело кусок длинного. */
export const scrubPattern = (values: readonly string[]): RegExp | null => {
  const forms = [...new Set(values.flatMap(scrubForms))].sort((a, b) => b.length - a.length)

  return forms.length ? new RegExp(forms.map(escapeRegex).join('|'), 'g') : null
}

export const scrubText = (text: string, pattern: RegExp | null): string =>
  pattern ? text.replace(pattern, SCRUB_MASK) : text

/**
 * Ответ инструмента без значений секретов: текст и данные. Картинки (снимки экрана) так не
 * проверить - их держат другие правила: поле пароля на экране показывает точки.
 */
export const scrubResult = (result: CallToolResult, pattern: RegExp | null): CallToolResult => {
  if (!pattern) return result

  let changed = false
  const content = result.content.map((part) => {
    if (part.type !== 'text') return part

    const text = scrubText(part.text, pattern)

    changed ||= text !== part.text

    return text === part.text ? part : { ...part, text }
  })
  const structured = result.structuredContent
    ? (JSON.parse(scrubText(JSON.stringify(result.structuredContent), pattern)) as Record<
        string,
        unknown
      >)
    : undefined

  if (structured && JSON.stringify(structured) !== JSON.stringify(result.structuredContent))
    changed = true

  if (!changed) return result

  return { ...result, content, ...(structured ? { structuredContent: structured } : {}) }
}
