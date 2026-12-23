import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Avatar } from '@agentic-workstation/ui/Avatar'
import { Badge } from '@agentic-workstation/ui/Badge'
import { Button } from '@agentic-workstation/ui/Button'
import { Card } from '@agentic-workstation/ui/Card'
import { ConfirmDialog } from '@agentic-workstation/ui/ConfirmDialog'
import { Notice } from '@agentic-workstation/ui/Notice'

import styles from '../AccountPane.module.scss'
import type { SignedInCardsProps } from '../AccountPane.types'
import { usedOf, spaceLevel } from '../../../../state/account-space.utils'
import { useAccountActions } from '../../../../state/account.queries'
import { useCloudActions } from '../../../../state/cloud.actions'
import { cloudIcon } from '../../../../state/cloud.utils'
import { ComputersCard } from './ComputersCard'
import { KeyCard } from './KeyCard'
import { NameCard } from './NameCard'
import { StorageCard } from './StorageCard'
import { SyncCard } from './SyncCard'

/** Аккаунт после входа: кто вошёл, что требует внимания, место, синхронизация, компьютеры, ключ. */
export const SignedInCards = ({ account, cloud }: SignedInCardsProps) => {
  const { t } = useTranslation()
  const { signOut, deleteAccount } = useAccountActions()
  const { showKey } = useCloudActions()
  const [isLeaving, setIsLeaving] = useState(false)
  const { step, info } = account
  const email = step.kind === 'signedIn' ? step.email : ''
  const level = info ? spaceLevel(info.space) : 'ok'
  const isSynced = cloud.status === 'synced' || cloud.status === 'syncing'

  const handleSignOut = () => {
    setIsLeaving(false)
    void signOut()
  }

  return (
    <>
      <Card>
        <div
          className={styles.me}
          data-align-ignore="the avatar stands at the middle of both lines, not at the email">
          <Avatar tone={0} initials={(email[0] ?? '?').toUpperCase()} size="lg" />
          <div className={styles.meText}>
            <span className={styles.email}>{email}</span>
            <Badge
              variant="soft"
              size="xs"
              tone={isSynced ? 'success' : 'warning'}
              icon={cloudIcon(cloud.status)}>
              {cloud.status === 'off' ? t('account.syncOff') : t(`cloud.status.${cloud.status}`)}
            </Badge>
          </div>
          <Button variant="ghost" size="sm" onClick={() => setIsLeaving(true)}>
            {t('account.signOut')}
          </Button>
        </div>
      </Card>
      {!cloud.keySaved && cloud.accountId && (
        <Notice
          tone="warning"
          label={t('account.key.save')}
          actions={
            <Button size="sm" variant="tinted" onClick={() => void showKey()}>
              {t('account.key.show')}
            </Button>
          }>
          {t('account.key.saveText')}
        </Notice>
      )}
      {info && level !== 'ok' && (
        <Notice
          tone="warning"
          label={
            level === 'full'
              ? t('account.space.full')
              : t('account.space.high', {
                  percent: Math.floor((usedOf(info.space) / info.space.limit) * 100),
                })
          }>
          {t(level === 'full' ? 'account.space.fullText' : 'account.space.highText')}
        </Notice>
      )}
      {info && <StorageCard space={info.space} />}
      <NameCard />
      <SyncCard cloud={cloud} hasEmail />
      {info && <ComputersCard info={info} />}
      <KeyCard cloud={cloud} />
      <Card title={t('account.delete.title')} description={t('account.delete.description')}>
        <Button size="sm" variant="danger" onClick={() => void deleteAccount()}>
          {t('account.delete.title')}
        </Button>
      </Card>
      <ConfirmDialog
        open={isLeaving}
        tone="primary"
        title={t('account.leave.title')}
        note={t('account.leave.note')}
        cancelLabel={t('common.cancel')}
        confirmLabel={t('account.signOut')}
        onClose={() => setIsLeaving(false)}
        onConfirm={handleSignOut}
      />
    </>
  )
}
