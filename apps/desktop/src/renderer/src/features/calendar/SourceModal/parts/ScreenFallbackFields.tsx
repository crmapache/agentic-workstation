import { useTranslation } from 'react-i18next'

import { Switch } from '@agentic-workstation/ui/Switch'
import { TextField } from '@agentic-workstation/ui/TextField'

import type { SourceFieldsProps } from '../SourceModal.types'
import { ConnectorField } from './ConnectorField'

/**
 * Запасной путь источника в браузере (ADR 0177): тот же календарь на экране, например в окне
 * KVM с рабочим ноутбуком. Включён - нужны коннектор Computer и приложение или окно.
 */
export const ScreenFallbackFields = ({ form, onChange }: SourceFieldsProps) => {
  const { t } = useTranslation()

  return (
    <>
      <Switch
        label={t('calendar.form.screenFallback')}
        description={t('calendar.form.screenFallbackNote')}
        checked={form.screenOn}
        onChange={(screenOn) => onChange({ screenOn })}
      />
      {form.screenOn && (
        <>
          <ConnectorField form={form} onChange={onChange} screen />
          <TextField
            label={t('calendar.form.screenApp')}
            placeholder="JetKVM"
            value={form.screenApp}
            onChange={(screenApp) => onChange({ screenApp })}
          />
        </>
      )}
    </>
  )
}
