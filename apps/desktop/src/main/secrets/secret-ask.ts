import { randomUUID } from 'node:crypto'

import { action, blankItem } from '../inbox/inbox-items'
import type { InboxService } from '../inbox/inbox-service'
import type { SecretAsk, SecretCaller } from './secret-access'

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

/**
 * Правка или удаление записи по просьбе ИИ (ADR 0252): что именно поменяется - строками, ответ
 * человека - да или нет. «В этом чате» нет: каждая правка - своё решение.
 */
export type SecretConfirm = (
  ask: {
    caller: SecretCaller
    who: string
    /** Что ИИ хочет сделать, после «wants to»: «change “GitHub”». */
    what: string
    lines: string[]
    body: string
    /** Подпись кнопки «да»: Apply, Delete. */
    yes: string
  },
  signal: AbortSignal,
) => Promise<boolean>

/** Кнопки карточки правки записи. */
const EDIT_ACTIONS = { yes: 'vault-edit-yes', no: 'vault-edit-no' } as const

/**
 * Карточка «ИИ хочет поменять или удалить запись», ответа которой ждёт вызов (InboxService.hold):
 * до нажатия книга не тронута, крестик и обрыв вызова - нет. Тон - attention и у удаления: вопрос
 * окно рисует одинаково, а другой тон снял бы пуш на телефон (`push/attention.ts`); опасное говорит
 * текст карточки.
 */
export const confirmThrough =
  (inbox: Pick<InboxService, 'hold'>): SecretConfirm =>
  async ({ caller, who, what, lines, body, yes }, signal) =>
    (await inbox.hold(
      blankItem({
        kind: 'permission',
        tone: 'attention',
        title: `${who} wants to ${what}`,
        body,
        source: who,
        projectPath: caller.projectPath,
        tool: 'Vault',
        detail: lines.join('\n'),
        requestId: `vault-edit-${randomUUID()}`,
        actions: [
          action('allow', { id: EDIT_ACTIONS.yes, label: yes, value: 'yes', primary: true }),
          action('deny', { id: EDIT_ACTIONS.no, label: 'Deny' }),
        ],
      }),
      signal,
    )) === 'yes'
