import { worksUnattended } from '@shared/providers'

import { stringArg, ArgumentError } from '../native-tools'
import type { PanelPort } from '../../../workstation/workstation-link'
import { CHAT_ONLY } from './workstation-args'

/** Когда разговору прочесть сообщение: на ближайшем шаге идущего хода или после него (ADR 0314). */
export type Delivery = 'now' | 'queue'

export const WHEN_ARG = {
  type: 'string',
  enum: ['now', 'queue'],
  description:
    'now (default) - it reads the message at the next step of its running turn; queue - after that turn ends, when the message must not distract it.',
}

export const deliveryArg = (args: Record<string, unknown>): Delivery => {
  const when = stringArg(args, 'when') || 'now'

  if (when !== 'now' && when !== 'queue') throw new ArgumentError('when is now or queue.')

  return when
}

const conversationIn = (port: PanelPort, conversationId: string) =>
  port.getState().conversations.find((one) => one.id === conversationId)

/**
 * Сообщение разговору от агента (ADR 0314). Сразу - теми же словами посреди хода, что пишет человек:
 * занятый чат прочтёт на ближайшем шаге. Чату, который ждёт человека, - только в очередь: сообщение
 * ответило бы на вопрос за него. Остальное решает сам разговор (провайдер без слов посреди хода,
 * команда «/», сессия не поднялась), поэтому куда оно легло, смотрим по его очереди, а не обещаем.
 */
export const deliver = async (
  port: PanelPort,
  conversationId: string,
  text: string,
  when: Delivery,
): Promise<string> => {
  // Сообщение от агента - не от человека: Antigravity его не берёт (ADR 0094).
  if (!worksUnattended(port.provider)) throw new ArgumentError(CHAT_ONLY)

  const conversation = conversationIn(port, conversationId)
  const queued = new Set(conversation?.queue.map((item) => item.id))
  const asksPerson = Boolean(conversation?.pending)
  const isBusy = conversation?.status !== 'idle' || asksPerson
  const message = { text, images: [] }

  if (when === 'queue' || asksPerson) await port.enqueue(conversationId, message)
  else await port.send(conversationId, message)

  const waits = conversationIn(port, conversationId)?.queue.some((item) => !queued.has(item.id))

  if (!waits) return isBusy ? 'sent: it reads the message at the next step of its turn' : 'sent'
  if (asksPerson)
    return 'queued: it waits on the person now, and a message would answer for them; it goes when that turn ends'
  if (when === 'queue') return 'queued until its turn ends'

  return isBusy
    ? 'queued until its turn ends: that turn does not take messages (the provider or a / command)'
    : 'queued: the conversation did not start, its tab shows why'
}
