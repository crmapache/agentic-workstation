import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { formatBytes } from '@agentic-workstation/feed-rules/file-size'
import { Button } from '@agentic-workstation/ui/Button'
import { Card } from '@agentic-workstation/ui/Card'
import { ConfirmDialog } from '@agentic-workstation/ui/ConfirmDialog'
import { HelpButton } from '@agentic-workstation/ui/HelpButton'
import { Switch } from '@agentic-workstation/ui/Switch'

import styles from '../SettingsDialog.module.scss'
import { useIdePrefs, useSetIdePrefs } from '../../../../state/ide-prefs.queries'
import { useClearRecordings, useRecordingsUsage } from '../../../../state/recordings.queries'
import { SettingRow } from './SettingRow'

/**
 * Карточка «Recordings» раздела Chat (ADR 0311): записывать ли, что ИИ делает в браузере и на экране,
 * сколько места это занимает и удалить всё. Где лежат и сколько живут - за «?».
 */
export const RecordingsCard = () => {
  const { t } = useTranslation()
  const { recordWork } = useIdePrefs()
  const save = useSetIdePrefs()
  const usage = useRecordingsUsage()
  const clear = useClearRecordings()
  const [isAsking, setIsAsking] = useState(false)
  const isEmpty = !usage?.count

  const handleToggle = (on: boolean) => void save({ recordWork: on })
  const handleAsk = () => setIsAsking(true)
  const handleClose = () => setIsAsking(false)
  const handleClear = () => {
    setIsAsking(false)
    void clear()
  }

  return (
    <Card
      title={t('settings.chat.recordTitle')}
      help={
        <HelpButton
          label={t('settings.chat.recordHelpLabel')}
          title={t('settings.chat.record')}
          text={t('settings.chat.recordHelp')}
          closeLabel={t('common.close')}
        />
      }>
      <div className={styles.rows}>
        <SettingRow
          label={t('settings.chat.record')}
          description={recordWork ? t('settings.chat.recordOn') : t('settings.chat.recordOff')}>
          <Switch
            label={t('settings.chat.record')}
            labelHidden
            checked={recordWork}
            onChange={handleToggle}
          />
        </SettingRow>
        <SettingRow
          label={t('settings.chat.recordKept')}
          description={
            isEmpty
              ? t('settings.chat.recordNone')
              : t('settings.chat.recordUsage', {
                  count: usage.count,
                  size: formatBytes(usage.bytes),
                })
          }>
          <Button size="sm" disabled={isEmpty} onClick={handleAsk}>
            {t('settings.chat.recordClear')}
          </Button>
        </SettingRow>
      </div>
      <ConfirmDialog
        open={isAsking}
        title={t('settings.chat.recordClearTitle')}
        note={t('settings.chat.recordClearNote')}
        cancelLabel={t('common.cancel')}
        confirmLabel={t('settings.chat.recordClear')}
        onConfirm={handleClear}
        onClose={handleClose}
      />
    </Card>
  )
}
