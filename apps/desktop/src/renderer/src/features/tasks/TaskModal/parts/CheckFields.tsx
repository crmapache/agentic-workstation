import { useTranslation } from 'react-i18next'

import { NO_CHECK } from '@shared/tasks'

import { ChoiceField } from '@agentic-workstation/ui/ChoiceField'
import { Switch } from '@agentic-workstation/ui/Switch'
import { TextArea } from '@agentic-workstation/ui/TextArea'
import { TextField } from '@agentic-workstation/ui/TextField'

import { useCheckFields } from '../TaskModal.hooks'
import type { CheckFieldsProps } from '../TaskModal.types'
import { CheckResult } from './CheckResult'

/**
 * Проверка перед запуском (ADR 0241): команда в папке проекта, которую IDE выполняет без модели
 * перед каждым плановым прогоном, её таймаут и чтение страниц Chrome - профиль и адреса по
 * строке. Под полями - последний итог сохранённой проверки. Как она работает - в «?» окна.
 */
export const CheckFields = ({ task, draft, onChange }: CheckFieldsProps) => {
  const { t } = useTranslation()
  const fields = useCheckFields(draft, onChange)
  const { check } = draft

  return (
    <>
      <Switch
        label={t('tasks.form.check.on')}
        description={t('tasks.form.check.onHint')}
        checked={fields.on}
        onChange={fields.toggle}
      />
      {fields.on && (
        <>
          <TextArea
            label={t('tasks.form.check.command')}
            placeholder={t('tasks.form.check.commandPlaceholder')}
            value={check.command}
            onChange={(command) => fields.set({ command })}
          />
          <ChoiceField
            label={t('tasks.form.check.timeout')}
            value={String(check.timeoutSec)}
            options={fields.timeouts}
            onPick={(seconds) => fields.set({ timeoutSec: Number(seconds) })}
          />
          <Switch
            label={t('tasks.form.check.browser')}
            description={t('tasks.form.check.browserHint')}
            checked={check.browser !== null}
            onChange={(on) =>
              fields.set({ browser: on ? { profile: '', origins: [] } : NO_CHECK.browser })
            }
          />
          {check.browser && (
            <TextField
              label={t('tasks.form.check.profile')}
              placeholder={t('tasks.form.check.profilePlaceholder')}
              value={check.browser.profile}
              onChange={(profile) => fields.setBrowser({ profile })}
            />
          )}
          {check.browser && (
            <TextArea
              label={t('tasks.form.check.origins')}
              placeholder={t('tasks.form.check.originsPlaceholder')}
              value={fields.origins}
              onChange={fields.setOrigins}
            />
          )}
          {task && <CheckResult task={task} />}
        </>
      )}
    </>
  )
}
