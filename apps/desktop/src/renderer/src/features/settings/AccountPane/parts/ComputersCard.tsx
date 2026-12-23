import { useState } from 'react'
import { Laptop } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { Card } from '@agentic-workstation/ui/Card'
import { ConfirmDialog } from '@agentic-workstation/ui/ConfirmDialog'

import styles from '../AccountPane.module.scss'
import type { ComputersCardProps } from '../AccountPane.types'
import rows from '../../SettingsDialog/SettingsDialog.module.scss'
import { SettingRow } from '../../SettingsDialog/parts/SettingRow'
import { momentLabel } from '../../../../lib/dates.utils'
import { useAccountActions } from '../../../../state/account.queries'
import { useClockFormat } from '../../../../state/ide-prefs.queries'

/**
 * Компьютеры аккаунта: этот, остальные и отдельной строкой прежние версии IDE, у которых своего
 * имени ещё нет. Убранный перестаёт получать новое, но скачанное и ключ остаются на нём - вопрос
 * об этом говорит.
 */
export const ComputersCard = ({ info }: ComputersCardProps) => {
  const { t } = useTranslation()
  const clockFormat = useClockFormat()
  const { removeComputer } = useAccountActions()
  const [now] = useState(Date.now)
  const [leaving, setLeaving] = useState<{ key: string | null; name: string } | null>(null)
  const { computers, olderSeenAt } = info
  const words = {
    today: t('inbox.nearDays.today'),
    yesterday: t('inbox.nearDays.yesterday'),
    tomorrow: t('inbox.nearDays.tomorrow'),
  }
  const seen = (at: number) =>
    t('account.computers.seen', { when: momentLabel(at, now, words, clockFormat) })
  const older = t('account.computers.older')

  const handleRemove = () => {
    if (leaving) void removeComputer(leaving.key)

    setLeaving(null)
  }

  return (
    <Card title={t('account.computers.title')} count={computers.length + (olderSeenAt ? 1 : 0)}>
      <div className={rows.rows}>
        {computers.map(({ key, name, app, seenAt, isHere }) => (
          <SettingRow
            key={key}
            label={name}
            description={t('account.computers.about', {
              version: app,
              seen: isHere ? t('account.computers.here') : seen(seenAt),
            })}>
            {isHere ? (
              <Laptop className={styles.here} aria-hidden />
            ) : (
              <Button variant="ghost" size="sm" onClick={() => setLeaving({ key, name })}>
                {t('account.computers.remove')}
              </Button>
            )}
          </SettingRow>
        ))}
        {olderSeenAt !== null && (
          <SettingRow
            label={older}
            description={t('account.computers.olderAbout', { seen: seen(olderSeenAt) })}>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setLeaving({ key: null, name: older })}>
              {t('account.computers.remove')}
            </Button>
          </SettingRow>
        )}
      </div>
      <ConfirmDialog
        open={leaving !== null}
        title={t('account.computers.removeTitle')}
        subject={leaving?.name}
        note={t('account.computers.removeNote')}
        cancelLabel={t('common.cancel')}
        confirmLabel={t('account.computers.remove')}
        onClose={() => setLeaving(null)}
        onConfirm={handleRemove}
      />
    </Card>
  )
}
