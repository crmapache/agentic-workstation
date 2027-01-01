import { LogIn, RotateCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { sharedKeyIdOf } from '@shared/shared-account'

import { Button } from '@agentic-workstation/ui/Button'
import { EmptyState } from '@agentic-workstation/ui/EmptyState'

import { usePanelAccounts } from '../panel-accounts.hooks'
import { accountTitle } from '../AccountsScreen/AccountsScreen.utils'
import { AcpSignInStep } from '../AccountsScreen/parts/AcpSignInStep'
import { useSharingActions } from '../../../state/sharing.queries'
import { useSignInCheck } from './LoginGate.hooks'
import styles from './LoginGate.module.scss'
import type { LoginGateProps } from './LoginGate.types'
import { otherSignedIn } from './LoginGate.utils'

/**
 * Экран вместо панели, пока аккаунт в работе не вошёл (как в ACC): «Sign in to Claude
 * Code» (у Codex - «to Codex») или «Sign in as X»; вход - как его ведёт провайдер (Claude -
 * Терминал, Codex - браузер), повторное нажатие, пока вход идёт, открывает его снова;
 * переключение на другой вошедший аккаунт и «Check again». Вошёл - экран уходит сам.
 */
export const LoginGate = ({ accounts }: LoginGateProps) => {
  const { t } = useTranslation()
  const panelAccounts = usePanelAccounts()
  const handleCheck = useSignInCheck()
  const current = accounts.accounts.find((account) => account.id === accounts.current)
  const isWaiting = accounts.signingIn === accounts.current
  // Чужой аккаунт (ADR 0309): входить некуда, доступ закрыл его хозяин.
  const shared = current?.shared
  const sharedKey = sharedKeyIdOf(accounts.current)
  const { retry } = useSharingActions()
  const others = otherSignedIn(accounts)
  // Вход аккаунта подменили (ADR 0318): экран входа встал сам, и человек должен знать почему.
  const isReplaced = accounts.lastOutcome === 'replaced'
  const problem = accounts.lastOutcome === 'open-failed' || accounts.lastOutcome === 'timeout'

  const handleLogIn = () => void panelAccounts.signIn(accounts.current)

  return (
    <EmptyState
      icon={LogIn}
      title={
        shared
          ? t(`agentPanel.loginGate.shared.${shared.state === 'version' ? 'version' : 'closed'}`)
          : current && current.id !== ''
            ? t('agentPanel.loginGate.signInAs', { account: accountTitle(current, t) })
            : t('agentPanel.loginGate.signIn')
      }
      description={
        shared
          ? t(
              `agentPanel.loginGate.shared.${shared.state === 'version' ? 'versionText' : shared.state}`,
            )
          : t(isReplaced ? 'agentPanel.loginGate.replaced' : 'agentPanel.loginGate.text')
      }
      action={
        <div className={styles.action}>
          {!shared && (
            <Button variant="primary" icon={LogIn} onClick={handleLogIn}>
              {isWaiting ? t('agentPanel.loginGate.openAgain') : t('agentPanel.loginGate.logIn')}
            </Button>
          )}
          {problem && !isWaiting && (
            <p className={styles.problem}>
              {accounts.lastOutcome === 'timeout'
                ? t('agentPanel.accounts.timeout')
                : t('agentPanel.loginGate.noTerminal')}
            </p>
          )}
          {isWaiting && <p className={styles.waiting}>{t('agentPanel.loginGate.finish')}</p>}
          {/* Агент ACP: страница входа и код - здесь же, без похода в меню (ADR 0092). */}
          {accounts.step && <AcpSignInStep step={accounts.step} />}
          {others.length > 0 && (
            <div className={styles.switch}>
              <p className={styles.waiting}>{t('agentPanel.loginGate.orSwitch')}</p>
              <div className={styles.accounts}>
                {others.map((account) => (
                  <Button
                    key={account.id || 'default'}
                    size="sm"
                    onClick={() => void panelAccounts.select(account.id)}>
                    {accountTitle(account, t)}
                  </Button>
                ))}
              </div>
            </div>
          )}
          <Button
            variant="ghost"
            icon={RotateCw}
            onClick={sharedKey ? () => void retry(sharedKey) : handleCheck}>
            {t('agentPanel.checkAgain')}
          </Button>
        </div>
      }
    />
  )
}
