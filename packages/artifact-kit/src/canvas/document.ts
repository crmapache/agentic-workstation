import { z } from 'zod'

import { asset } from '../schema/document.ts'
import { line } from '../schema/fields.ts'
import { ASSET } from '../schema/plain.ts'
import { CANVAS_KIND, CANVAS_ENTRY, isCanvasPath, CANVAS_LIMITS } from './plain.ts'
import type { CanvasDoc } from './plain.ts'

const address = z.string().regex(ASSET)

/**
 * Проверка сохранённого холста. Нарочно не часть схемы страницы: публичный сервер проверяет страницы
 * ею, и холст, чей скрипт написала модель, на наш домен не попадёт, даже если IDE о нём попросит.
 */
const shape = z.strictObject({
  kind: z.literal(CANVAS_KIND),
  title: line(140),
  files: z.record(z.string().refine(isCanvasPath), address),
  source: address.optional(),
  cover: address.optional(),
  assets: z.record(address, asset),
})

/** Содержание версии холста; null - это не холст или он не цел. */
export const canvasOf = (value: unknown): CanvasDoc | null => {
  const parsed = shape.safeParse(value)
  if (!parsed.success) return null
  const doc = parsed.data
  const used = [...Object.values(doc.files), doc.source, doc.cover].filter(
    (src) => src !== undefined,
  )
  const isWhole =
    CANVAS_ENTRY in doc.files &&
    Object.keys(doc.files).length <= CANVAS_LIMITS.files &&
    used.every((src) => Object.hasOwn(doc.assets, src))

  return isWhole ? doc : null
}
