import type { z } from 'zod'

/**
 * Поля блока словами, понятными агенту: `{ title, note?, items: [{ label, value: number }] }`.
 * Собирается из самой схемы, поэтому справка не расходится с проверкой.
 */
interface Def {
  type: string
  innerType?: z.ZodType
  getter?: () => z.ZodType
  element?: z.ZodType
  items?: z.ZodType[]
  options?: z.ZodType[]
  entries?: Record<string, string>
  values?: unknown[]
  shape?: Record<string, z.ZodType>
  checks?: { _zod: { def: { check: string; maximum?: number; value?: number } } }[]
}

export const defOf = (schema: z.ZodType) => (schema as unknown as { def: Def }).def

/** Как названо поле в самой схеме: строка с разметкой, абзацы, адрес файла, день. */
export const kindOf = (schema: z.ZodType): string | null => {
  const kind = schema.meta()?.kind

  return typeof kind === 'string' ? kind : null
}

const NAMES: Record<string, string> = { line: 'string', prose: 'text', number: 'number' }

export const signatureOf = (schema: z.ZodType): string => {
  const kind = kindOf(schema)
  if (kind) return NAMES[kind] ?? kind
  const def = defOf(schema)
  switch (def.type) {
    case 'optional':
      return def.innerType ? signatureOf(def.innerType) : 'unknown'
    case 'string':
    case 'number':
    case 'boolean':
      return def.type
    case 'enum':
      return Object.values(def.entries ?? {})
        .map((value) => JSON.stringify(value))
        .join(' | ')
    case 'array':
      return `[${def.element ? signatureOf(def.element) : ''}]`
    case 'tuple':
      return `[${(def.items ?? []).map(signatureOf).join(', ')}]`
    case 'union':
      return (def.options ?? []).map(signatureOf).join(' | ')
    case 'lazy':
      return 'same'
    case 'object':
      return fieldsOf(schema)
    default:
      return def.type
  }
}

const fieldsOf = (schema: z.ZodType) => {
  const fields = Object.entries(defOf(schema).shape ?? {}).map(([name, field]) => {
    const isOptional = defOf(field).type === 'optional'
    const type = signatureOf(field)
    const about =
      field.description ?? (isOptional ? defOf(field).innerType?.description : undefined)

    // Строка - обычное дело, её тип не пишем: короче и легче читать.
    return `${name}${isOptional ? '?' : ''}${type === 'string' ? '' : `: ${type}`}${about ? ` /* ${about} */` : ''}`
  })

  return `{ ${fields.join(', ')} }`
}
