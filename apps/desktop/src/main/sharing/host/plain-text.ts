import { markdownOf } from '../../harness/scan/harness-markdown'

/**
 * Невидимый знак, который не пробел и не часть слова: слова для модели те же, а агент перестаёт
 * видеть в них свою разметку.
 */
const JOINER = '\u2060'

/**
 * Слова гостя - только словами (ADR 0309). Агент сам, внутри своего процесса, раскрывает `@путь` и
 * вкладывает файл с диска, где работает, - то есть с диска хозяина (замерено на Claude Code 2.1.358:
 * `@/tmp/x` отдал содержимое и без инструмента чтения). Адреса почты не трогаются: упоминание
 * начинается не посреди слова.
 */
export const withoutMentions = (text: string): string =>
  text.replace(/(^|[^\p{L}\p{N}_])@/gu, (_whole, before: string) => `${before}${JOINER}@${JOINER}`)

/**
 * Команда в начале сообщения - только из разрешённых: остальные меняют сам процесс агента или его
 * настройки у хозяина (`/config`, `/mcp`, `/plugin`). Прочее остаётся словами.
 */
export const withoutCommands = (text: string, allowed: RegExp): string => {
  const start = text.trimStart()

  return start.startsWith('/') && !allowed.test(start) ? `${JOINER}${start}` : text
}

/** Поля шапки скилла и команды, которые только описывают их. */
const HEAD_FIELDS = [
  'name',
  'description',
  'when_to_use',
  'argument-hint',
  'disable-model-invocation',
  'user-invocable',
] as const

/**
 * Скилл или команда гостя для агента у хозяина. Шапка собирается заново: `hooks` в ней - команды,
 * которые выполнились бы у хозяина, `allowed-tools` сняло бы вопросы. Тело - без `@файл` и вставок
 * команд: и то и другое агент раскрывает сам.
 */
export const plainSkill = (text: string): string => {
  const { meta, body } = markdownOf(text)
  const head = HEAD_FIELDS.flatMap((field) => {
    const value = meta[field]

    return typeof value === 'string' || typeof value === 'boolean'
      ? [`${field}: ${JSON.stringify(value)}`]
      : []
  })
  const plain = withoutMentions(body)
    // Вставку команды агент выполнил бы сам, у хозяина: пусть зовёт её руками гостя, с его «да».
    .replace(/!`([^`\n]+)`/g, '(run this command and use its output: `$1`)')
    .replaceAll('```!', '``` ')

  return ['---', ...head, '---', plain].join('\n')
}
