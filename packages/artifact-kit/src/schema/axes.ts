import { z } from 'zod'

import { label, shown, amount } from './fields.ts'

/** Ряды и оси графиков. */
export const cats = z.array(label(40)).min(2).max(120).describe('names along the bottom')

export const series = (most: number) =>
  z
    .array(z.strictObject({ name: label(), values: z.array(amount) }))
    .min(1)
    .max(most)

export const step = amount
  .positive()
  .optional()
  .describe('distance between the grid lines, picked by itself')

export const axis = z.strictObject({
  name: label(40),
  min: amount.optional(),
  max: amount.optional(),
  step,
  ...shown,
})
