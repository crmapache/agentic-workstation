import { useTranslation } from 'react-i18next'

import type {
  CalendarOptionsWire,
  CalendarSourceFormWire,
} from '@agentic-workstation/remote-protocol/planning-edit-wire-types'
import { Section } from '@agentic-workstation/ui/Section'
import { TextField } from '@agentic-workstation/ui/TextField'

import type { useSourceForm } from '../SourceScreen.hooks'
import styles from '../SourceScreen.module.scss'
import { connectorsOf } from '../SourceScreen.utils'
import { OptionList } from '../../../../shell/OptionList/OptionList'
import { AiFields } from './AiFields'
import { GoogleCalendars } from './GoogleCalendars'

/**
 * Поля вида источника: подключение (одно - выбрано само и не показывается), у Google - календари
 * аккаунта, у ICS - ссылка (у правки пустая - прежняя, телефон видит только её хост), у ИИ -
 * страница или приложение и указания.
 */
export const KindFields = ({
  screen,
  options,
  source,
}: {
  screen: ReturnType<typeof useSourceForm>
  options: CalendarOptionsWire
  source: CalendarSourceFormWire | null
}) => {
  const { t } = useTranslation()
  const { form, update } = screen
  const connectors = connectorsOf(options, form.kind)

  if (form.kind === 'ics') {
    return (
      <TextField
        size="touch"
        type="url"
        label={t('calendarSources.form.icsUrl')}
        placeholder={
          source?.kind === 'ics'
            ? t('calendarSources.form.icsKeep', { host: source.urlMask })
            : 'https://'
        }
        value={form.url}
        onChange={(url) => update({ url })}
      />
    )
  }

  return (
    <>
      {connectors.length === 0 && (
        <p className={styles.note}>{t('calendarSources.form.noConnector')}</p>
      )}
      {connectors.length > 1 && (
        <Section size="sm" title={t(`calendarSources.form.${connectorWord[form.kind]}`)}>
          <OptionList
            label={t(`calendarSources.form.${connectorWord[form.kind]}`)}
            options={connectors.map((one) => ({ value: one.connectorId, label: one.label }))}
            isSelected={(value) => value === form.connectorId}
            onSelect={(connectorId) => update({ connectorId, calendarIds: [] })}
          />
        </Section>
      )}
      {form.kind === 'google' && form.connectorId && (
        <GoogleCalendars screen={screen} options={options} />
      )}
      {(form.kind === 'ai-browser' || form.kind === 'ai-screen') && (
        <AiFields screen={screen} options={options} />
      )}
    </>
  )
}

/** Как называется подключение вида в форме. */
const connectorWord = {
  google: 'account',
  'ai-browser': 'browser',
  'ai-screen': 'computer',
} as const
