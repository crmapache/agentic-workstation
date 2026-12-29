import type { TFunction } from 'i18next'

import type { ClaudeAccount } from '@shared/accounts'

/**
 * Имя аккаунта: данное человеком, иначе почта (её часть до @). Обычный вход без имени - «вход по
 * умолчанию» и с известной почтой: она стоит строкой под именем, а имя говорит, что это за вход.
 * Чужой аккаунт по ключу (ADR 0309) - по имени компьютера хозяина.
 */
export const accountTitle = (account: ClaudeAccount, t: TFunction): string =>
  (account.shared &&
    (account.shared.hostLabel
      ? t('agentPanel.accounts.sharedBy', { name: account.shared.hostLabel })
      : t('agentPanel.accounts.shared'))) ||
  account.alias ||
  (account.id === ''
    ? t('agentPanel.accounts.defaultTitle')
    : account.email.split('@')[0] || t('agentPanel.accounts.untitled'))
