import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'

import { usePanelAccounts } from '../../panel-accounts.hooks'
import { usePanelState, usePanelCapabilities } from '../../panel.queries'
import { usePanelStore } from '../../panel.store'

/**
 * Вход истёк, как в ACC: «Log in» - войти заново в аккаунт, на котором идут разговоры (как
 * входит провайдер), «Switch account» - только когда есть куда переключиться. Кнопки - действия
 * плашки ошибки, в её тоне; что потом отправить заново, говорит сама плашка.
 */
export const SignInActions = () => {
  const { t } = useTranslation()
  const panelAccounts = usePanelAccounts()
  const { data: state } = usePanelState()
  const openMenu = usePanelStore((store) => store.openMenu)
  const hasOthers = (state?.accounts.accounts.length ?? 0) > 1
  // У агента ACP вход идёт по шагам на своём экране (код со страницы): экран открывается сразу.
  const isAcp = usePanelCapabilities().accounts === 'acp'

  const handleSignIn = () => {
    if (isAcp) openMenu('accounts')
    void panelAccounts.signIn(state?.accounts.current ?? '')
  }

  const handleSwitch = () => openMenu('accounts')

  return (
    <>
      <Button size="sm" variant="tinted" onClick={handleSignIn}>
        {t('agentPanel.notice.logIn')}
      </Button>
      {hasOthers && (
        <Button size="sm" variant="tinted" onClick={handleSwitch}>
          {t('agentPanel.notice.switchAccount')}
        </Button>
      )}
    </>
  )
}
