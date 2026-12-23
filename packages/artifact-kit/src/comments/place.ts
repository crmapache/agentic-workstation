import { z } from 'zod'

import { NAME_MAX, TEXT_MAX } from './thread.ts'

/** Что гость прислал о комментарии: сервер принимает только это. */
export const place = z.union([
  z.strictObject({
    quote: z.string().min(1).max(1000),
    before: z.string().max(64).optional(),
    after: z.string().max(64).optional(),
  }),
  z.strictObject({ block: z.string().min(1).max(80) }),
])

export const wordsShape = z.strictObject({
  id: z.uuid(),
  by: z.string().trim().min(1).max(NAME_MAX),
  text: z.string().trim().min(1).max(TEXT_MAX),
})
