/**
 * Файл, который ИИ проверил, чтобы приложить людям (ADR 0302), - из ответа его вызова check_file. По
 * ответу, а не по имени инструмента: у провайдеров оно пишется по-разному. Правило одно у окна IDE
 * (карточка с первой страницей) и телефона (карточка словами): человек говорит «отправь» с обоих.
 */
export type CheckedFile = {
  id: string
  name: string
  what: string
  recipient: string
  /** Чем кончилась проверка: ready, refused или unchecked; из новой версии IDE - любое слово. */
  status: string
  verdict: string
}

const LINK = /^aw:\/\/attachment\/([\w-]+)$/

/** Ответ об одном файле: список полки (checked_files) этой отметки не несёт. */
const CHECKED = /"checked":\s*true/

const textAt = (value: Record<string, unknown>, key: string): string =>
  typeof value[key] === 'string' ? value[key] : ''

/** Первый объект JSON в тексте: провайдер дописывает к ответу своё - где лежит картинка. */
const firstObject = (text: string): Record<string, unknown> | null => {
  const start = text.indexOf('{')
  const end = text.indexOf('\n}', start)

  try {
    return JSON.parse(text.slice(start, end < 0 ? undefined : end + 2)) as Record<string, unknown>
  } catch {
    return null
  }
}

/** Проверенный файл из текста ответа; вызов был о другом или ответ обрезан - null. */
export const checkedFileIn = (text: string): CheckedFile | null => {
  const value = CHECKED.test(text) ? firstObject(text) : null
  const id = value && LINK.exec(textAt(value, 'file'))?.[1]

  return value && id
    ? {
        id,
        name: textAt(value, 'name'),
        what: textAt(value, 'what'),
        recipient: textAt(value, 'recipient'),
        status: textAt(value, 'status'),
        verdict: textAt(value, 'verdict'),
      }
    : null
}
