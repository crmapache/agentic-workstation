import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'

import { HelpButton } from '@agentic-workstation/ui/HelpButton'
import { Section } from '@agentic-workstation/ui/Section'

import { useAccountState, useAccountActions } from '../../../state/account.queries'
import { useCloudState } from '../../../state/cloud.queries'
import styles from './AccountPane.module.scss'
import { CodeCard } from './parts/CodeCard'
import { JoinCard } from './parts/JoinCard'
import { LocalCloudCards } from './parts/LocalCloudCards'
import { LossNotice } from './parts/LossNotice'
import { MergeCard } from './parts/MergeCard'
import { SignedInCards } from './parts/SignedInCards'
import { SignInCard } from './parts/SignInCard'

/**
 * Раздел «Account» (ADR 0276): вход по почте кодом из письма, второй компьютер, что делать со своим,
 * а после входа - место, синхронизация, компьютеры и ключ восстановления. Шаг ведёт главный
 * процесс, раздел его только рисует. Без входа облако работает ключом этого компьютера, как и
 * раньше, - его карточки стоят под входом.
 */
export const AccountPane = () => {
  const { t } = useTranslation()
  const { data: account } = useAccountState()
  const { data: cloud } = useCloudState()
  const { refresh } = useAccountActions()

  // Место и компьютеры меняются без событий: раздел открыли - спросить свежее один раз.
  useEffect(() => {
    void refresh()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- один вопрос на открытие раздела
  }, [])

  if (!account || !cloud) return null

  const { step, loss } = account
  const isOut = step.kind === 'signedOut' || (step.kind === 'signedIn' && loss !== null)

  return (
    <Section
      title={t('settings.sections.account')}
      description={t('account.description')}
      help={
        <HelpButton
          label={t('account.help.label')}
          title={t('account.help.title')}
          text={t('account.help.text')}
          closeLabel={t('common.close')}
        />
      }>
      <div className={styles.stack}>
        {loss && step.kind !== 'joining' && step.kind !== 'merge' && <LossNotice loss={loss} />}
        {isOut && <SignInCard email={step.kind === 'signedIn' ? step.email : ''} />}
        {step.kind === 'code' && <CodeCard step={step} />}
        {step.kind === 'joining' && <JoinCard step={step} />}
        {step.kind === 'merge' && <MergeCard step={step} />}
        {step.kind === 'signedOut' && !loss && <LocalCloudCards cloud={cloud} />}
        {step.kind === 'signedIn' && !loss && <SignedInCards account={account} cloud={cloud} />}
      </div>
    </Section>
  )
}
