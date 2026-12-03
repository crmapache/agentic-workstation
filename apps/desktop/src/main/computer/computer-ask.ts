import type { CapsuleAsk } from '@shared/computer'
import type { Conversation } from '@shared/conversation'

/**
 * Чего ждёт от человека разговор, держащий компьютер (ADR 0159): вопрос (AskUserQuestion и его
 * подобия у других провайдеров), разрешение на вызов или план. Разговор не стоит на вопросе -
 * null. Строка капсулы узкая, поэтому у вопроса - его короткая метка, а без неё сам вопрос:
 * целиком он в чате, куда ведёт кнопка капсулы.
 */
export const capsuleAskOf = (
  conversation: Pick<Conversation, 'status' | 'pending'>,
  now: number,
): CapsuleAsk | null => {
  const { pending } = conversation

  if (conversation.status !== 'waiting' || !pending) return null

  if (pending.kind === 'question') {
    const [first] = pending.questions

    return {
      kind: 'question',
      text: first ? first.header.trim() || first.question.trim() : '',
      at: now,
    }
  }

  if (pending.kind === 'permission') {
    return { kind: 'permission', text: pending.description.trim() || pending.toolName, at: now }
  }

  return { kind: 'plan', text: '', at: now }
}

/** Тот же ли это вопрос: момент не в счёт - каждое состояние панели принесло бы свой. */
export const isSameAsk = (a: CapsuleAsk | null, b: CapsuleAsk | null): boolean =>
  a === b || (a !== null && b !== null && a.kind === b.kind && a.text === b.text)
