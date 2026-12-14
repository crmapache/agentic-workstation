import { Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { shownUsage } from '@shared/account-usage'

import { Button } from '@agentic-workstation/ui/Button'

import { usePanelPrefs, usePanelState, usePanelCapabilities } from '../panel.queries'
import { PanelScreen } from '../PanelScreen/PanelScreen'
import { OUTCOME_VIEWS, UNAVAILABLE_KEYS } from './AccountsScreen.constants'
import { useAccountsScreen } from './AccountsScreen.hooks'
import styles from './AccountsScreen.module.scss'
import type { AccountsListProps } from './AccountsScreen.types'
import { AccountCard } from './parts/AccountCard'
import { AccountDialogs } from './parts/AccountDialogs'
import { AcpSignIn } from './parts/AcpSignIn'
import { DesignSignIn } from './parts/DesignSignIn'
import { ImportableList } from './parts/ImportableList'

/**
 * Аккаунты провайдера: на каком идут разговоры, вошёл ли CLI в каждый, новый аккаунт; у
 * Claude - ещё вход в Claude Design и аккаунты, уже заведённые в amazing-claude-code. Вход ведёт
 * провайдер (Claude - Терминал, Codex - браузер) - панель ждёт его сама. Сменить аккаунт - разговоры перейдут на него, как только
 * освободятся. Пояснения - за «?» в шапке листа, а не абзацами здесь.
 */
export const AccountsScreen = () => {
  const accounts = usePanelState().data?.accounts
  // Агент ACP - один вход силами его CLI, а не список аккаунтов (ADR 0092).
  const isAcp = usePanelCapabilities().accounts === 'acp'

  if (!accounts) return null

  return isAcp ? <AcpSignIn accounts={accounts} /> : <AccountsList accounts={accounts} />
}

const AccountsList = ({ accounts }: AccountsListProps) => {
  const { t } = useTranslation()
  const screen = useAccountsScreen(accounts)
  const isClaude = usePanelCapabilities().accounts === 'claude'
  const { modelLimits } = usePanelPrefs()
  const isSigningIn = accounts.signingIn !== null
  const outcome = accounts.lastOutcome ? OUTCOME_VIEWS[accounts.lastOutcome] : null
  const unavailable = accounts.capability ? UNAVAILABLE_KEYS[accounts.capability] : undefined

  return (
    <PanelScreen
      title={t('agentPanel.menu.titles.accounts.title')}
      notice={
        isSigningIn
          ? { tone: 'info', text: t('agentPanel.accounts.waiting') }
          : outcome && { tone: outcome.tone, text: t(outcome.key) }
      }
      noticeAction={
        isSigningIn && (
          <Button size="sm" variant="tinted" onClick={screen.cancelSignIn}>
            {t('agentPanel.accounts.cancel')}
          </Button>
        )
      }>
      {/* Проба: CLI не держит два входа порознь - словами, почему (и Add неактивна). */}
      {unavailable && <div className={styles.unavailable}>{t(unavailable)}</div>}
      <ul className={styles.list}>
        {accounts.accounts.map((account) => {
          const usage = accounts.usage[account.id]

          return (
            <AccountCard
              key={account.id || 'default'}
              account={account}
              usage={usage && shownUsage(usage, modelLimits)}
              refusedUntil={accounts.refusedUntil?.[account.id]}
              isCurrent={account.id === accounts.current}
              busy={screen.busy || isSigningIn}
              onSelect={screen.select}
              onSignIn={screen.signIn}
              onRename={screen.setRenaming}
              onForget={screen.askForget}
            />
          )
        })}
      </ul>
      <div className={styles.footer}>
        <Button
          variant="primary"
          icon={Plus}
          disabled={screen.busy || isSigningIn || unavailable !== undefined}
          onClick={screen.add}>
          {t('agentPanel.accounts.add')}
        </Button>
        {isClaude && <DesignSignIn busy={screen.busy || isSigningIn} />}
      </div>
      {isClaude && (
        <ImportableList
          accounts={accounts.importable}
          busy={screen.busy}
          onImport={screen.importAccount}
        />
      )}
      <AccountDialogs
        key={screen.renaming?.id ?? 'none'}
        confirm={screen.confirm}
        renaming={screen.renaming}
        onConfirm={screen.confirmed}
        onCloseConfirm={screen.closeConfirm}
        onRename={screen.rename}
        onCloseRename={() => screen.setRenaming(null)}
      />
    </PanelScreen>
  )
}
