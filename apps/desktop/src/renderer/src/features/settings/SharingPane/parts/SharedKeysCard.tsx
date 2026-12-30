import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@agentic-workstation/ui/Badge'
import { Button } from '@agentic-workstation/ui/Button'
import { Card } from '@agentic-workstation/ui/Card'
import { ConfirmDialog } from '@agentic-workstation/ui/ConfirmDialog'

import { SHARED_TONES } from '../SharingPane.constants'
import styles from '../SharingPane.module.scss'
import type { SharedKeysCardProps } from '../SharingPane.types'
import { keyFacts, accountName, providerName } from '../SharingPane.utils'
import rows from '../../SettingsDialog/SettingsDialog.module.scss'
import { SettingRow } from '../../SettingsDialog/parts/SettingRow'
import { useProviders } from '../../../../state/providers.queries'
import { useSharingActions } from '../../../../state/sharing.queries'
import { KeySpending } from './KeySpending'

/** Выданные ключи: кто на связи и сколько потратил, пауза и отзыв. Оба обрывают идущий ответ. */
export const SharedKeysCard = ({ keys, offers }: SharedKeysCardProps) => {
  const { t } = useTranslation()
  const { data: providers = [] } = useProviders()
  const { pause, revoke } = useSharingActions()
  const [leaving, setLeaving] = useState<{ id: string; label: string } | null>(null)

  const handleRevoke = () => {
    if (leaving) void revoke(leaving.id)

    setLeaving(null)
  }

  return (
    <Card title={t('sharing.keys.title')} count={keys.length}>
      <div className={rows.rows}>
        {keys.map((key) => (
          <SettingRow
            key={key.id}
            label={key.label}
            description={keyFacts(
              t,
              key,
              `${providerName(providers, key.provider)}, ${accountName(t, offers, key)}`,
            )}
            readings={<KeySpending sharedKey={key} />}>
            <div className={styles.controls}>
              <Badge variant="soft" tone={SHARED_TONES[key.state]}>
                {t(`sharing.keys.states.${key.state}`)}
              </Badge>
              {key.state !== 'expired' && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => void pause(key.id, key.state !== 'paused')}>
                  {t(key.state === 'paused' ? 'sharing.keys.resume' : 'sharing.keys.pause')}
                </Button>
              )}
              <Button variant="ghost" size="sm" onClick={() => setLeaving(key)}>
                {t('sharing.keys.revoke')}
              </Button>
            </div>
          </SettingRow>
        ))}
      </div>
      <ConfirmDialog
        open={leaving !== null}
        title={t('sharing.keys.revokeTitle')}
        subject={leaving?.label}
        note={t('sharing.keys.revokeNote')}
        cancelLabel={t('common.cancel')}
        confirmLabel={t('sharing.keys.revoke')}
        onClose={() => setLeaving(null)}
        onConfirm={handleRevoke}
      />
    </Card>
  )
}
