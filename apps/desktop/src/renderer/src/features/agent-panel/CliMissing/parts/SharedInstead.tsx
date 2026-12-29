import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'

import styles from '../CliMissing.module.scss'
import { usePanelAccounts } from '../../panel-accounts.hooks'
import { usePanelState, usePanelCapabilities } from '../../panel.queries'
import { accountTitle } from '../../AccountsScreen/AccountsScreen.utils'

/**
 * Своего CLI нет, а чужой аккаунт по ключу есть (ADR 0309): у Kimi и Antigravity агент стоит у хозяина, и
 * ставить себе ничего не нужно.
 */
export const SharedInstead = () => {
  const { t } = useTranslation()
  const { select } = usePanelAccounts()
  const { accounts } = usePanelCapabilities()
  const shared = (usePanelState().data?.accounts.accounts ?? []).filter(
    (account) => account.shared && account.signedIn !== false,
  )

  if (accounts !== 'acp' || shared.length === 0) return null

  return (
    <div className={styles.shared}>
      <p className={styles.sharedText}>{t('agentPanel.cliMissingShared')}</p>
      {shared.map((account) => (
        <Button key={account.id} size="sm" onClick={() => void select(account.id)}>
          {accountTitle(account, t)}
        </Button>
      ))}
    </div>
  )
}
