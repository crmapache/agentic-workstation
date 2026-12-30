import { z } from 'zod'

import { line } from './fields.ts'
import { ASSET, KINDS, LANGS } from './plain.ts'
import type { Block } from './registry.ts'

/** Файл страницы: имя для скачивания и размеры, чтобы место под картинку было известно сразу. */
export const asset = z.strictObject({
  name: z.string().max(255),
  type: z.string().max(100),
  size: z.number().int().min(0),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
})
export type Asset = z.infer<typeof asset>

/** Контур карты: его считает IDE при сохранении (атлас на страницу не едет). */
const frame = z.strictObject({
  width: z.number().positive(),
  height: z.number().positive(),
  /** Как точка ложится на рисунок: x = kx * долгота + bx, y = ky * меркатор широты + by. */
  kx: z.number(),
  bx: z.number(),
  ky: z.number(),
  by: z.number(),
  land: z
    .string()
    .max(200_000)
    .regex(/^[MLZ\d .-]*$/),
  near: z
    .string()
    .max(400_000)
    .regex(/^[MLZ\d .-]*$/),
})
export type MapFrame = z.infer<typeof frame>

export const head = z.strictObject({
  title: line(140),
  lead: line(400).optional(),
  kind: z.enum(KINDS).optional(),
  lang: z.enum(LANGS).optional(),
  foot: line(300).optional(),
  blocks: z.array(z.unknown()).min(1).max(120),
  assets: z.record(z.string().regex(ASSET), asset).optional(),
  maps: z.record(z.string().max(40), frame).optional(),
})

/** Содержание артефакта: то, что пишет агент, плюс файлы и контуры карт, которые добавила IDE. */
export type ArtifactDoc = Omit<z.infer<typeof head>, 'blocks'> & { blocks: Block[] }
