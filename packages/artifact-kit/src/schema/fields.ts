import { z } from 'zod'

import { ICON_NAMES } from '../draw/icon-names.ts'
import { LINK, TONES } from './plain.ts'

/**
 * Поля, из которых сложены блоки. Подписи к ним видит агент: из них собирается справка скилла,
 * поэтому они по-английски и коротко.
 */

/** Строка с простой разметкой: **жирный**, *курсив*, `код`, ==выделение==, [ссылка](https://...). */
export const line = (max = 600) => z.string().trim().min(1).max(max).meta({ kind: 'line' })

/** Абзацы: пустая строка делит, разметка та же. */
export const prose = z.string().trim().min(1).max(20_000).meta({ kind: 'prose' })

/** Подпись без разметки: имена рядов, осей, вкладок. */
export const label = (max = 90) => z.string().trim().min(1).max(max)

/** Код и вывод команд: пробелы важны, поэтому без trim. */
export const source = z.string().min(1).max(40_000)

export const tone = z.enum(TONES).meta({ kind: 'Tone' })

export const iconName = z.enum(ICON_NAMES).meta({ kind: 'Icon' })

/** Число: конечное, иначе график рисовать не из чего. */
export const amount = z.number().finite()
export const percent = z.number().min(0).max(100)

export const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'a day like "2026-12-31"')
  .meta({ kind: 'day' })

/** Метка в капсуле. */
export const badge = z.strictObject({ text: label(40), tone: tone.optional() })

/** Картинка, звук, видео или файл: путь на диске, а в сохранённой странице - адрес внутри неё. */
export const file = z.string().trim().min(1).max(1000).meta({ kind: 'file' })

export const link = z
  .string()
  .trim()
  .max(2000)
  .regex(LINK, 'an http(s) address, mailto: or #section-id')
  .meta({ kind: 'link' })

/** Как показать число: приставка, единица. */
export const shown = {
  prefix: z.string().max(6).optional(),
  unit: z.string().max(12).optional().describe('with its own leading space: " ms"'),
}

/** Шапка любого рисунка с данными. */
export const heading = {
  title: line(140),
  note: line(200).optional(),
}

/** Ячейка таблицы: текст, число или маленькая вставка. */
export const cell = z.union([
  z.string().max(600).meta({ kind: 'line' }),
  amount,
  z.boolean(),
  z.strictObject({ badge: label(40), tone: tone.optional() }),
  z.strictObject({ meter: percent, unit: z.string().max(6).optional() }),
  z.strictObject({ trend: z.array(amount).min(2).max(60) }),
])
export type Cell = z.infer<typeof cell>
