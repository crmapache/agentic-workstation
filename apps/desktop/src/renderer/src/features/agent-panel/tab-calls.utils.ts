import type { Conversation } from '@shared/conversation'
import type { ProviderId } from '@shared/providers'
import type { SoundEvent } from '@shared/sounds'

import type { TabCall } from './panel.types'

/** Поводы, которые зовут вопросом, на котором стоит ход: их снимает ответ. */
const ASKING_REASONS: ReadonlySet<SoundEvent> = new Set(['permission', 'question', 'plan'])

/** Стоит ли зов на вопросе разговора: повод - вопрос, и разговор правда ждёт ответа. */
export const isAskingCall = (
  reason: SoundEvent,
  conversation: Pick<Conversation, 'pending'> | undefined,
): boolean => ASKING_REASONS.has(reason) && Boolean(conversation?.pending)

/**
 * Разговор пошёл дальше, и звать больше не о чем (ADR 0143): после зова начался новый ход (лимит
 * переждали или сменили аккаунт, ответили с телефона, очередь ушла сама) или снят вопрос,
 * на котором он стоял. Свет вкладки и точка проекта гаснут, даже если на чат не смотрели:
 * они говорят «тебя ждут», а уже не ждут.
 */
export const isCallSettled = (
  call: Pick<TabCall, 'at' | 'asking'>,
  conversation: Pick<Conversation, 'turnStartedAt' | 'pending'>,
): boolean =>
  (conversation.turnStartedAt !== null && conversation.turnStartedAt > call.at) ||
  (call.asking && conversation.pending === null)

/**
 * Чей свет гаснет по новому состоянию панели provider: вкладка закрыта (её нет в состоянии)
 * или её разговор пошёл дальше. Свет вкладок других панелей это состояние не трогает.
 */
export const settledCalls = (
  calls: Readonly<Record<string, TabCall>>,
  provider: ProviderId,
  conversations: readonly Pick<Conversation, 'id' | 'turnStartedAt' | 'pending'>[],
): string[] => {
  const byId = new Map(conversations.map((conversation) => [conversation.id, conversation]))

  return Object.entries(calls)
    .filter(([id, call]) => {
      if (call.provider !== provider) return false

      const conversation = byId.get(id)

      return !conversation || isCallSettled(call, conversation)
    })
    .map(([id]) => id)
}
