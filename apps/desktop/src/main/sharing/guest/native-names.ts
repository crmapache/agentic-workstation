import { isRecord } from '@shared/records'

import { HANDS_SERVER } from '../hands/hands-server'

const HANDS_NAME = new RegExp(`^mcp__${HANDS_SERVER}__(\\w+)$`)

/** Поля, где агент называет инструмент. */
const NAME_FIELDS: readonly string[] = ['name', 'tool_name', 'toolName', 'last_tool_name']

/** Что передали инструменту и что он ответил - слова человека и модели: там имя - просто текст. */
const CONTENT_FIELDS: readonly string[] = [
  'input',
  'tool_input',
  'updatedInput',
  'wireToolInputs',
  'wire_tool_inputs',
  'toolUseResult',
  'tool_use_result',
]

const plain = (name: string): string => HANDS_NAME.exec(name)?.[1] ?? name

const renamed = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(renamed)
  if (!isRecord(value)) return value

  return Object.fromEntries(
    Object.entries(value).map(([field, inner]) => {
      if (CONTENT_FIELDS.includes(field)) return [field, inner]
      if (typeof inner === 'string')
        return [field, NAME_FIELDS.includes(field) ? plain(inner) : inner]
      // Список инструментов процесса - просто имена.
      if (field === 'tools' && Array.isArray(inner)) {
        return [field, inner.map((one: unknown) => (typeof one === 'string' ? plain(one) : one))]
      }

      return [field, renamed(inner)]
    }),
  )
}

/**
 * Имена рук - как у встроенных инструментов: лента, карточки разрешений и переписка у гостя те же, что
 * у своего Claude Code. Меняются только сами имена: в содержимом файлов и словах они остаются.
 */
export const withNativeNames = <T extends Record<string, unknown>>(message: T): T =>
  renamed(message) as T
