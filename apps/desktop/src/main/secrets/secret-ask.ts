import { randomUUID } from 'node:crypto'

import { action, blankItem } from '../inbox/inbox-items'
import type { InboxService } from '../inbox/inbox-service'
import type { SecretAsk } from './secret-access'

/**
 * Вопрос хранилища, который ждёт человека, - для тех, кто покажет его ещё где-то (капсула
 * Computer Use, ADR 0173): карточка уведомлений, разговор, что спрашивается и можно ли «в этом
 * чате». Ответ оттуда идёт нажатием кнопки этой же карточки.
 */
export type SecretQuestion = {
  itemId: string
  conversationId: string | null
  title: string
  remember: boolean
}

/** Кто ещё показывает вопросы хранилища: вопрос встал и вопрос снят (ответ, отказ, обрыв). */
export type SecretQuestions = {
  asked: (question: SecretQuestion) => void
  settled: (itemId: string) => void
}

/** Кнопки карточки: id - те, что нажимает и капсула. */
export const SECRET_ACTIONS = {
  once: 'allow-once',
  chat: 'allow-chat',
  deny: 'deny',
} as const

/**
 * Карточка «ИИ хочет подставить секрет» с ответом, которого ждёт вызов (InboxService.hold).
 * «В этом чате» - только где ответ правда запомнится (remember). Пока карточка ждёт, вопрос виден и
 * тем, кто слушает (questions), - снимается он с ответом по любой дороге.
 */
export const askThrough =
  (inbox: Pick<InboxService, 'hold'>, questions: () => SecretQuestions | null): SecretAsk =>
  async ({ caller, who, title, detail, reason, remember }, signal) => {
    const item = blankItem({
      kind: 'permission',
      tone: 'attention',
      title: `${who} wants to use ${title}`,
      body:
        reason ?? `From the Vault: ${detail}. The AI does not see the value; the IDE puts it in.`,
      source: who,
      projectPath: caller.projectPath,
      tool: 'Vault',
      detail,
      requestId: `secret-${randomUUID()}`,
      actions: [
        action('allow', {
          id: SECRET_ACTIONS.once,
          label: 'Allow once',
          value: 'once',
          primary: true,
        }),
        ...(remember
          ? [
              action('allow', {
                id: SECRET_ACTIONS.chat,
                label: 'Allow in this chat',
                value: 'chat',
              }),
            ]
          : []),
        action('deny', { id: SECRET_ACTIONS.deny, label: 'Deny' }),
      ],
    })

    questions()?.asked({
      itemId: item.id,
      conversationId: caller.conversationId,
      title,
      remember,
    })

    try {
      return await inbox.hold(item, signal)
    } finally {
      questions()?.settled(item.id)
    }
  }
