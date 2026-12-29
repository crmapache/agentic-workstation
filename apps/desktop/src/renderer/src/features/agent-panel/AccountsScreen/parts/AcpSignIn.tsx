import { useTranslation } from 'react-i18next'

import type { AccountsState } from '@shared/accounts'

import { Badge } from '@agentic-workstation/ui/Badge'
import { Button } from '@agentic-workstation/ui/Button'

import { OUTCOME_VIEWS } from '../AccountsScreen.constants'
import { usePanelAccounts } from '../../panel-accounts.hooks'
import { PanelScreen } from '../../PanelScreen/PanelScreen'
import { SettingsItem } from '../../SettingsItem/SettingsItem'
import { AccountCard } from './AccountCard'
import styles from './AcpSignIn.module.scss'
import { AcpSignInStep } from './AcpSignInStep'

/** У чужого аккаунта имени и выхода нет: ключ убирают в Settings → Shared accounts. */
const NO_ACTION = () => undefined

/**
 * Вход агента ACP (ADR 0092): один аккаунт, вход силами CLI агента. Antigravity открывает
 * страницу Google, а код с неё человек вставляет сюда; Kimi сам открывает страницу и
 * показывает код устройства, который вводят там. Пояснения - за «?» в шапке листа.
 */
export const AcpSignIn = ({ accounts }: { accounts: AccountsState }) => {
  const { t } = useTranslation()
  const panelAccounts = usePanelAccounts()
  const account = accounts.accounts.find((one) => !one.shared)
  // Чужие аккаунты по ключам (ADR 0309): есть они - есть и выбор между ними и своим.
  const shared = accounts.accounts.filter((one) => one.shared)
  const isOwnCurrent = accounts.current === ''
  const step = accounts.step ?? null
  const isSigningIn = accounts.signingIn !== null
  const outcome = accounts.lastOutcome ? OUTCOME_VIEWS[accounts.lastOutcome] : null

  const handleSignIn = () => void panelAccounts.signIn('')
  const handleCancel = () => void panelAccounts.cancelSignIn()
  const handleSignOut = () => void panelAccounts.signOut('')
  const handleSelect = (id: string) => void panelAccounts.select(id)

  const signInActions = isSigningIn ? (
    <Button size="sm" variant="ghost" onClick={handleCancel}>
      {t('agentPanel.accounts.cancel')}
    </Button>
  ) : (
    <>
      <Button
        size="sm"
        variant={account?.signedIn === true || !isOwnCurrent ? 'secondary' : 'primary'}
        onClick={handleSignIn}>
        {t('agentPanel.accounts.signIn')}
      </Button>
      {account?.signedIn === true && (
        <Button size="sm" variant="ghost" onClick={handleSignOut}>
          {t('agentPanel.accounts.logout')}
        </Button>
      )}
    </>
  )

  return (
    <PanelScreen
      title={t('agentPanel.menu.titles.accounts.title')}
      notice={
        isSigningIn
          ? { tone: 'info', text: t('agentPanel.accounts.acp.waiting') }
          : outcome && { tone: outcome.tone, text: t(outcome.key) }
      }>
      {/* Аккаунт - той же карточкой, что у остальных провайдеров (SettingsItem). */}
      <ul className={styles.list}>
        <SettingsItem
          title={account?.email || t('agentPanel.accounts.acp.account')}
          selected={shared.length > 0 && isOwnCurrent}
          badges={
            <>
              {account?.signedIn === true && (
                <Badge tone="success">{t('agentPanel.accounts.signedIn')}</Badge>
              )}
              {account?.signedIn === false && <Badge>{t('agentPanel.accounts.signedOut')}</Badge>}
            </>
          }
          details={[account?.plan]}
          // Рядом стоят чужие аккаунты - вход и выход показывают, к какому они относятся.
          actions={
            shared.length > 0 && (
              <>
                {!isOwnCurrent && (
                  <Button size="sm" variant="primary" onClick={() => handleSelect('')}>
                    {t('agentPanel.accounts.use')}
                  </Button>
                )}
                {signInActions}
              </>
            )
          }>
          {accounts.upgradeUrl && (
            <a className={styles.link} href={accounts.upgradeUrl} target="_blank" rel="noreferrer">
              {t('agentPanel.accounts.acp.upgrade')}
            </a>
          )}
        </SettingsItem>
        {shared.map((one) => (
          <AccountCard
            key={one.id}
            account={one}
            usage={undefined}
            refusedUntil={undefined}
            isCurrent={one.id === accounts.current}
            busy={isSigningIn}
            onSelect={({ id }) => handleSelect(id)}
            onSignIn={handleSignIn}
            onRename={NO_ACTION}
            onForget={NO_ACTION}
          />
        ))}
      </ul>

      {step && <AcpSignInStep step={step} />}

      {shared.length === 0 && <div className={styles.actions}>{signInActions}</div>}
    </PanelScreen>
  )
}
