import { z } from 'zod'

import { place, wordsShape } from './place.ts'

const id = z.uuid()
/** Какой ИИ написал: имя провайдера. Не список: сервер старше IDE незнакомого провайдера не отвергнет. */
const ai = z.string().regex(/^[a-z][a-z-]{0,19}$/)
/** Слова приходят из страницы: метку автора и время ставит тот, кто их принял, а не она. */
const message = wordsShape.extend({
  uid: z.string().max(80),
  time: z.number(),
  ai: ai.optional(),
})

/** Действие над комментарием, как его присылает страница. */
export const commentAct = z.discriminatedUnion('act', [
  z.strictObject({ act: z.literal('add'), thread: z.strictObject({ id, at: place, message }) }),
  z.strictObject({ act: z.literal('reply'), threadId: id, message }),
  z.strictObject({ act: z.literal('resolve'), threadId: id, resolved: z.boolean() }),
  z.strictObject({ act: z.literal('remove-message'), threadId: id, messageId: id }),
  z.strictObject({ act: z.literal('remove-thread'), threadId: id }),
])
