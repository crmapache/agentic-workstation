import { z } from 'zod'

import { ID, ITEM_ID, CONVERSATION_ID } from './command-fields'
import { isAddress } from './frame'
import { ALL_PROJECTS, PROJECT_KEY_PATTERN } from './project-key'
import { p256dhBytes, pushAuthBytes, isPushEndpointShape } from './push'

/**
 * Что телефон говорит IDE. Каждое сообщение - JSON-объект с версией протокола `p` и видом
 * `k`. Рукопожатие идёт открытым телом (счётчик 0): ключей ещё нет, оно их и даёт. Всё
 * остальное - только запечатанным, иначе IDE его не прочтёт.
 */

export const PROTOCOL_VERSION = 1

const P = z.literal(PROTOCOL_VERSION)

const ADDRESS = z.string().refine(isAddress, 'not an address')

/** SPKI P-256 в base64 - около 124 знаков. */
const PUBLIC_KEY = z.string().min(40).max(400)

/** Пара: телефон доказывает, что видел QR, и приносит свои ключи. */
export const pairInitSchema = z.object({
  p: P,
  k: z.literal('pairInit'),
  deviceId: ADDRESS,
  label: z.string().max(200),
  staticPub: PUBLIC_KEY,
  ephemeralPub: PUBLIC_KEY,
  proof: z.string().max(100),
})

/** Спаренный телефон вернулся: свежий эфемерный ключ, за который ручается долгий. */
export const sessionInitSchema = z.object({
  p: P,
  k: z.literal('sessionInit'),
  deviceId: ADDRESS,
  ephemeralPub: PUBLIC_KEY,
})

export type PairInit = z.output<typeof pairInitSchema>

export type SessionInit = z.output<typeof sessionInitSchema>

/** Открытое слово телефона: пара или переподключение. Остальное открытым не принимается. */
export const parseHandshake = (value: unknown): PairInit | SessionInit | null => {
  const parsed = z.discriminatedUnion('k', [pairInitSchema, sessionInitSchema]).safeParse(value)

  return parsed.success ? parsed.data : null
}

const helloSchema = z.object({
  p: P,
  k: z.literal('hello'),
  client: z.object({ name: z.string().max(80), version: z.string().max(40) }).optional(),
})

const inventorySchema = z.object({ p: P, k: z.literal('inventory') })

/**
 * Стук телефона, пока экран открыт (раз в 25 с): IDE считает телефон на связи, пока слышит его
 * не реже раза в 45 с, и отвечает лёгким pong с тем же n. По pong телефон и знает, что IDE
 * жива: молчание после стука - IDE не отвечает, без переспроса всего списка машины.
 */
const pingSchema = z.object({ p: P, k: z.literal('ping'), n: z.int().min(0).optional() })

/**
 * Телефон забывает эту IDE («Forget this IDE»): пусть и IDE его отпустит обычным отзывом. Без
 * этого слова пара осталась бы в списке IDE, пока человек не отзовёт её руками.
 */
const unpairSchema = z.object({ p: P, k: z.literal('unpair') })

/**
 * Подписка браузера телефона на пуши (push.ts): куда будить его, когда он не на связи. Шлётся
 * каждой IDE после включения уведомлений и заново на каждой новой линии - подписка, потерянная
 * IDE или заменённая браузером, так возвращается сама. IDE держит её у записи телефона.
 */
const pushSetSchema = z.object({
  p: P,
  k: z.literal('pushSet'),
  endpoint: z.string().refine(isPushEndpointShape, 'not a push service address'),
  p256dh: z.string().refine((text) => p256dhBytes(text) !== null, 'not a P-256 point'),
  auth: z.string().refine((text) => pushAuthBytes(text) !== null, 'not a push secret'),
})

/** Уведомления на телефоне выключили: IDE забывает подписку и больше не будит. */
const pushClearSchema = z.object({ p: P, k: z.literal('pushClear') })

/**
 * Что смотреть: разговор (лента и состояние), прогон сценария или очереди проекта (`*` -
 * доска всех очередей). Ровно что-то одно. since и epoch - что у телефона уже есть: тот же
 * epoch и номер в журнале - придут только заплатки после него, иначе снимок.
 *
 * Подписка каждого вида у телефона одна: один разговор, один прогон, одни очереди - экран у
 * телефона тоже один. Новая подписка того же вида заменяет прежнюю без отписки; телефон
 * держит у себя то же правило (watch-desk), а отписка от того, что уже заменено, ничего не
 * снимает.
 */
const PROJECT_SCOPE = z
  .string()
  .refine((scope) => scope === ALL_PROJECTS || PROJECT_KEY_PATTERN.test(scope), 'not a project')

const watchFields = {
  conversationId: CONVERSATION_ID.optional(),
  runId: ID.optional(),
  projectKey: PROJECT_SCOPE.optional(),
}

const oneTarget = (value: { conversationId?: unknown; runId?: unknown; projectKey?: unknown }) =>
  [value.conversationId, value.runId, value.projectKey].filter((field) => field !== undefined)
    .length === 1

const subscribeSchema = z
  .object({
    p: P,
    k: z.literal('subscribe'),
    ...watchFields,
    since: z.int().min(0).optional(),
    epoch: z.string().max(40).optional(),
  })
  .refine(oneTarget, 'subscribe to exactly one thing')

const unsubscribeSchema = z
  .object({ p: P, k: z.literal('unsubscribe'), ...watchFields })
  .refine(oneTarget, 'unsubscribe from exactly one thing')

/** Просьба выполнить команду: id - чтобы ответ (`result`) нашёл свою кнопку на телефоне. */
const cmdSchema = z.object({
  p: P,
  k: z.literal('cmd'),
  id: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
  name: z.string().max(80),
  args: z.unknown(),
})

/** Кусок сообщения тяжелее кадра: id сообщения, номер куска, сколько всего, текст куска. */
const partSchema = z.object({
  p: P,
  k: z.literal('part'),
  id: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
  i: z.int().min(0),
  n: z.int().min(2),
  d: z.string(),
})

/**
 * Голосовой звонок (ADR 0104): начать (ref - чтобы ответ нашёл свою кнопку и повтор не начал
 * второй звонок), положить трубку, «Стоп», микрофон, пауза и возврат (страница скрыта или снова
 * видна), сколько ответа проиграно. Звук микрофона идёт не словом, а телом кадра (audio-frame.ts).
 * Чтение вслух ответа из ленты (ADR 0106) - без звонка: ref - чтобы конец нашёл своё нажатие, n -
 * номер чтения в кадрах звука, разговор и элемент ленты - что читать.
 */
const CALL = { p: P, k: z.literal('voice'), callId: ID }

const voiceSchema = z.discriminatedUnion('act', [
  z.object({ p: P, k: z.literal('voice'), act: z.literal('start'), ref: ID }),
  z.object({ ...CALL, act: z.literal('end') }),
  z.object({ ...CALL, act: z.literal('stop') }),
  z.object({ ...CALL, act: z.literal('mute'), on: z.boolean() }),
  z.object({ ...CALL, act: z.literal('pause') }),
  z.object({ ...CALL, act: z.literal('resume') }),
  z.object({
    ...CALL,
    act: z.literal('played'),
    epoch: z.int().min(0).max(0xffff),
    ms: z.number().min(0).max(3_600_000),
  }),
  z.object({
    p: P,
    k: z.literal('voice'),
    act: z.literal('read'),
    ref: ID,
    n: z.int().min(0).max(0xffff),
    conversationId: CONVERSATION_ID,
    itemId: ITEM_ID,
  }),
  z.object({ p: P, k: z.literal('voice'), act: z.literal('stopReading'), ref: ID }),
])

/**
 * Живая картинка работы ИИ (ADR 0310): смотреть разговор (pictures false - окошко свёрнуто, хватит
 * подписи), хватит, и «показал кадр n». Следующие кадры IDE шлёт вслед за показанными: на плохой
 * сети их просто меньше, а не всё больше опоздание. Смотрит телефон один разговор за раз.
 */
const liveSchema = z.discriminatedUnion('act', [
  z.object({
    p: P,
    k: z.literal('live'),
    act: z.literal('watch'),
    conversationId: CONVERSATION_ID,
    pictures: z.boolean(),
  }),
  z.object({ p: P, k: z.literal('live'), act: z.literal('stop') }),
  z.object({ p: P, k: z.literal('live'), act: z.literal('seen'), n: z.int().min(0) }),
])

export const phoneMessageSchema = z.union([
  helloSchema,
  inventorySchema,
  pingSchema,
  unpairSchema,
  pushSetSchema,
  pushClearSchema,
  subscribeSchema,
  unsubscribeSchema,
  cmdSchema,
  partSchema,
  voiceSchema,
  liveSchema,
])

export type PhoneMessage = z.output<typeof phoneMessageSchema>

export type PhoneMessageKind = PhoneMessage['k']

export type SubscribeMessage = z.output<typeof subscribeSchema>

export type UnsubscribeMessage = z.output<typeof unsubscribeSchema>

export type CmdMessage = z.output<typeof cmdSchema>

export type PartMessage = z.output<typeof partSchema>

export type PushSetMessage = z.output<typeof pushSetSchema>

export type VoicePhoneMessage = z.output<typeof voiceSchema>

export type LivePhoneMessage = z.output<typeof liveSchema>

/** Запечатанное слово телефона после открытия; null - не сообщение протокола. */
export const parsePhoneMessage = (value: unknown): PhoneMessage | null => {
  const parsed = phoneMessageSchema.safeParse(value)

  return parsed.success ? parsed.data : null
}

/** Сколько раз в минуту можно каждое слово, кроме команд (у них - свои числа). */
export const MESSAGE_LIMITS: Readonly<Record<Exclude<PhoneMessageKind, 'cmd'>, number>> = {
  hello: 30,
  inventory: 60,
  ping: 20,
  unpair: 6,
  pushSet: 12,
  pushClear: 12,
  subscribe: 120,
  unsubscribe: 120,
  part: 400,
  // Отчёт о проигранном - пять раз в секунду, пока звучит ответ; остальное - кнопки звонка.
  voice: 600,
  // «Показал» - на каждый кадр, их до восьми в секунду.
  live: 900,
}

/** И рукопожатия - открытые слова, на которые IDE отвечает дорогой работой (ECDH). */
export const HANDSHAKE_LIMITS = { sessionInit: 12, revoked: 6 } as const
