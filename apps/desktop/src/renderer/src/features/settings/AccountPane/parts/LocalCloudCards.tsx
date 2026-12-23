import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { Notice } from '@agentic-workstation/ui/Notice'

import type { CloudCardProps } from '../AccountPane.types'
import { useCloudActions } from '../../../../state/cloud.actions'
import { KeyCard } from './KeyCard'
import { RecoveryKeyForm } from './RecoveryKeyForm'
import { SyncCard } from './SyncCard'

/**
 * Облако без почты: ключ этого компьютера работает и так. Ключ другого компьютера можно ввести
 * руками, а пропавший - начать заново.
 */
export const LocalCloudCards = ({ cloud }: CloudCardProps) => {
  const { t } = useTranslation()
  const { connect, startOver } = useCloudActions()
  const [isEntering, setIsEntering] = useState(false)
  const isLost = cloud.failure === 'keyLost'

  const handleConnect = async (key: string) => {
    const code = await connect(key)

    if (!code) setIsEntering(false)

    return code === 'badKey'
      ? t('account.errors.badKey')
      : code === 'noKeychain'
        ? t('cloud.failure.noKeychain')
        : undefined
  }

  return (
    <>
      {isLost && (
        <Notice
          tone="warning"
          label={t('account.key.lost')}
          actions={
            <Button size="sm" variant="tinted" onClick={() => void startOver()}>
              {t('account.key.startOver')}
            </Button>
          }>
          {t('account.key.lostText')}
        </Notice>
      )}
      <SyncCard cloud={cloud} />
      <KeyCard
        cloud={cloud}
        action={
          !isEntering &&
          !isLost && (
            <Button variant="ghost" size="sm" onClick={() => setIsEntering(true)}>
              {t('account.key.useAnother')}
            </Button>
          )
        }>
        {(isEntering || isLost) && (
          <RecoveryKeyForm submitLabel={t('account.key.connect')} onSubmit={handleConnect} />
        )}
      </KeyCard>
    </>
  )
}
