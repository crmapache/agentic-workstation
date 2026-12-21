import type { InboxItem } from '@shared/inbox'
import { awaitsValues } from '@shared/secrets'

import { action, blankItem } from '../inbox/inbox-items'
import type { InboxService } from '../inbox/inbox-service'
import type { SecretCaller } from './secret-access'
import type { SecretBook } from './secret-book'
import { viewOf } from './secret-views'

/** Ключ уведомления «впиши значения»: по нему оно закрывается, когда запись заполнили. */
const FILL_KEY = 'vault-fill:'

/**
 * Уведомление «ИИ просит вписать значения» (vault_prepare). Кнопка открывает запись в окне и на
 * телефоне (ADR 0260); ключ - по записи: повторная просьба о той же записи встаёт на место прежней,
 * а не рядом.
 */
export const fillAskItem = (
  caller: SecretCaller,
  who: string,
  entry: { id: string; title: string },
): InboxItem =>
  blankItem({
    kind: 'message',
    tone: 'attention',
    title: `${who} asks you to fill in “${entry.title}” in the Vault`,
    body: 'Open the entry in the Vault and type the values there. The AI uses them without seeing them, and they never go through the chat.',
    source: who,
    projectPath: caller.projectPath,
    key: `${FILL_KEY}${entry.id}`,
    actions: [action('openVault', { value: entry.id, primary: true }), action('dismiss')],
  })

/**
 * Уведомления «впиши значения» записей, которым ждать больше нечего: заполнили - в окне, с телефона
 * или на другом компьютере - закрываются словом answered, удалённой - withdrawn. Само значение не
 * читается: только заполнено ли поле.
 */
export const settleFillAsks = (
  inbox: Pick<InboxService, 'all' | 'close'>,
  book: Pick<SecretBook, 'get'>,
): void => {
  for (const item of inbox.all()) {
    if (item.doneAt !== 0 || !item.key.startsWith(FILL_KEY)) continue

    const entry = book.get(item.key.slice(FILL_KEY.length))

    if (!entry || entry.deleted) inbox.close(item.id, 'withdrawn')
    else if (!awaitsValues(viewOf(entry, 0, null))) inbox.close(item.id, 'answered')
  }
}
