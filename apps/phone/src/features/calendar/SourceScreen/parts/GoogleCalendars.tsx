import { useTranslation } from 'react-i18next'

import type { CalendarOptionsWire } from '@agentic-workstation/remote-protocol/planning-edit-wire-types'
import { Section } from '@agentic-workstation/ui/Section'

import type { useSourceForm } from '../SourceScreen.hooks'
import styles from '../SourceScreen.module.scss'
import { OptionList } from '../../../../shell/OptionList/OptionList'

/**
 * Календари аккаунта Google галочками; ни одного не отмечено - основной, как у формы окна. Аккаунт
 * не ответил - строкой, что читается основной.
 */
export const GoogleCalendars = ({
  screen,
  options,
}: {
  screen: ReturnType<typeof useSourceForm>
  options: CalendarOptionsWire
}) => {
  const { t } = useTranslation()
  const { form, update } = screen
  const calendars =
    options.google.find((one) => one.connectorId === form.connectorId)?.calendars ?? []

  const handleToggle = (id: string) =>
    update({
      calendarIds: form.calendarIds.includes(id)
        ? form.calendarIds.filter((one) => one !== id)
        : [...form.calendarIds, id],
    })

  return (
    <Section size="sm" title={t('calendarSources.form.calendars')}>
      {calendars.length === 0 ? (
        <p className={styles.note}>{t('calendarSources.form.calendarsNone')}</p>
      ) : (
        <OptionList
          label={t('calendarSources.form.calendars')}
          shape="square"
          options={calendars.map((one) => ({
            value: one.id,
            label: one.name,
            ...(one.primary && { description: t('calendarSources.form.primary') }),
          }))}
          isSelected={(id) => form.calendarIds.includes(id)}
          onSelect={handleToggle}
        />
      )}
    </Section>
  )
}
