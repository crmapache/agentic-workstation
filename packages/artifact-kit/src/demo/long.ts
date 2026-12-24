import type { z } from 'zod'

import { defOf, kindOf } from '../guide/signature.ts'
import type { Loose } from './make.ts'

/**
 * Блок с самыми длинными подписями, какие пропустит схема: обычные русские слова до предела поля,
 * необязательные подписи и метки заполнены, списки удлинены, числа семизначные. Примеры схемы
 * короткие: на них проверка ширин молчала, а у владельца метка из пяти слов вылезла из карточки.
 */
const WORDS =
  'в отпуске, проверить в январе согласование договора с подрядчиком обещано сегодня доступ к финансам ответственный за производство перенесено на понедельник уведомления сопровождение клиентов без ошибок решить до пятницы еженедельная сверка остатков'.split(
    ' ',
  )
/** Подпись длиннее - уже абзац: он только растёт вниз, новых случаев не даёт. */
const LONGEST = 120
/** Длина списка: столько колонок у самой широкой доски. */
const ROWS = 5
/** Списки, чью длину не держит соседнее поле. */
const LISTS = new Set(['items', 'columns', 'cards', 'fields', 'params', 'tables', 'lines'])

const AMOUNTS = new Set(['value', 'values', 'from', 'to', 'target'])
const SUM = '1 284 500 ₽'
/** Что словами не набивают: сумма в крупном числе и единица у чисел. */
const FIXED: Record<string, string> = { value: SUM, price: SUM, unit: ' часов', prefix: '' }

let turn = 0
const phrase = (max: number): string => {
  const from = turn++ * 5
  let text = ''
  for (let i = from; ; i++) {
    const word = WORDS[i % WORDS.length] ?? ''
    const next = text ? `${text} ${word}` : word.charAt(0).toUpperCase() + word.slice(1)
    if (next.length > Math.min(max, LONGEST)) return text || next.slice(0, max)
    text = next
  }
}

const limitOf = (schema: z.ZodType, check: 'max_length' | 'less_than'): number => {
  const found = defOf(schema).checks?.find(({ _zod }) => _zod.def.check === check)?._zod.def

  return found?.maximum ?? found?.value ?? Number.POSITIVE_INFINITY
}

const wordsOf = (schema: z.ZodType, value: unknown, key: string): unknown => {
  const isCoded = defOf(schema).checks?.some(({ _zod }) => _zod.def.check === 'string_format')
  const max = limitOf(schema, 'max_length')
  // Код, абзацы, адреса и дни - как в примере: их ширину держат свои правила.
  if (isCoded || max >= 2000 || !['line', null].includes(kindOf(schema))) return value

  return FIXED[key] ?? phrase(max)
}

const grow = (schema: z.ZodType, value: unknown, key: string): unknown => {
  const { type, innerType, getter, element, items = [], options = [], shape = {} } = defOf(schema)
  switch (type) {
    case 'lazy':
      return getter && grow(getter(), value, key)
    case 'optional':
      return innerType && grow(innerType, value, key)
    case 'union': {
      const fit = options.find((option) => option.safeParse(value).success)

      return fit && value !== undefined ? grow(fit, value, key) : value
    }
    case 'string':
      return wordsOf(schema, value, key)
    case 'number': {
      const isAmount = AMOUNTS.has(key) && limitOf(schema, 'less_than') > 1000

      return typeof value === 'number' && isAmount && !isIndex(schema)
        ? Math.round(value * 18_345.6)
        : value
    }
    case 'array': {
      if (!Array.isArray(value) || !element) return value
      // Точки на рисунке не повторяются: две на одном месте спорили бы сами с собой.
      const isPlaced = value.some((one) => typeof one === 'object' && one !== null && 'x' in one)
      const wanted = LISTS.has(key) && !isPlaced ? Math.min(ROWS, limitOf(schema, 'max_length')) : 0
      const length = Math.max(value.length, wanted)

      return Array.from({ length }, (_, i) => grow(element, value[i % value.length], key))
    }
    case 'tuple':
      return Array.isArray(value) ? items.map((item, i) => grow(item, value[i], key)) : value
    case 'object': {
      const given = (value ?? {}) as Record<string, unknown>
      const made = Object.fromEntries(
        Object.entries(shape)
          .map(([name, field]) => [name, grow(field, given[name], name)] as const)
          .filter(([, one]) => one !== undefined),
      )

      // Вставка, которой в примере нет, годится только целой: метка сложится из слов, ось - нет.
      return value === undefined && !schema.safeParse(made).success ? undefined : made
    }
    default:
      return value
  }
}

/** Целое - место в списке, а не количество. */
const isIndex = (schema: z.ZodType) =>
  defOf(schema).checks?.some(({ _zod }) => _zod.def.check === 'number_format') ?? false

export const longOf = (shape: z.ZodType, { type, ...fields }: Loose): Loose => ({
  type,
  ...(grow(shape, fields, '') as Record<string, unknown>),
})
