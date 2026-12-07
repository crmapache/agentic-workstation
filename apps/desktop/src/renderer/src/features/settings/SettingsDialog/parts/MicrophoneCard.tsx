import { Mic, Square } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Card } from '@agentic-workstation/ui/Card'
import { IconButton } from '@agentic-workstation/ui/IconButton'
import { ProgressBar } from '@agentic-workstation/ui/ProgressBar'

import styles from '../SettingsDialog.module.scss'
import type { VoiceCardProps } from '../SettingsDialog.types'
import { useMicCheck, useMicrophones } from '../../microphone.hooks'
import { microphoneOf, microphoneChoices, chosenMicrophoneValue } from '../../microphone.utils'
import { PickRow } from './PickRow'
import { SettingRow } from './SettingRow'

/**
 * Микрофон звонков с компьютера (Settings → Voice, ADR 0154): выбор входа - сразу и посреди
 * звонка; не подключён - звонок слушает системный и возвращается к выбранному сам. Проверка
 * показывает уровень того входа, который откроет звонок: «меня не слышно» видно тут же.
 */
export const MicrophoneCard = ({ settings, onChange }: VoiceCardProps) => {
  const { t } = useTranslation()
  const { devices, refresh } = useMicrophones()
  const check = useMicCheck(settings.microphone, refresh)
  const saved = settings.microphone

  const handlePick = (value: string) =>
    onChange({ ...settings, microphone: microphoneOf(value, devices, saved) })

  return (
    <Card>
      <div className={styles.rows}>
        <PickRow
          label={t('settings.voice.microphone')}
          description={t('settings.voice.microphoneHint')}
          value={chosenMicrophoneValue(saved, devices)}
          options={microphoneChoices(t, devices, saved)}
          onPick={handlePick}
        />
        <SettingRow
          label={t('settings.voice.micCheck')}
          description={
            check.failed ? t('settings.voice.micCheckFailed') : t('settings.voice.micCheckHint')
          }>
          <div className={styles.meter}>
            <ProgressBar value={check.level} label={t('settings.voice.micLevel')} />
            <IconButton
              icon={check.isChecking ? Square : Mic}
              label={
                check.isChecking
                  ? t('settings.voice.micCheckStop')
                  : t('settings.voice.micCheckStart')
              }
              size="sm"
              active={check.isChecking}
              onClick={check.toggle}
            />
          </div>
        </SettingRow>
      </div>
    </Card>
  )
}
