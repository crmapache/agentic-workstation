import { useTranslation } from 'react-i18next'

import type { CalendarOptionsWire } from '@agentic-workstation/remote-protocol/planning-edit-wire-types'
import { Section } from '@agentic-workstation/ui/Section'
import { Switch } from '@agentic-workstation/ui/Switch'
import { TextArea } from '@agentic-workstation/ui/TextArea'
import { TextField } from '@agentic-workstation/ui/TextField'

import type { useSourceForm } from '../SourceScreen.hooks'
import styles from '../SourceScreen.module.scss'
import { WEEKS } from '../SourceScreen.utils'
import { OptionList } from '../../../../shell/OptionList/OptionList'

/** Без входа - пустая строка выбора: записи хранилища по id, «не входить» - пусто. */
const NO_SIGN_IN = ''

/**
 * Поля источника, который читает ИИ: в браузере - профиль Chrome, страница, клики и запись входа
 * хранилища (только имена, значений телефон не видит); на экране - приложение. Указания и сколько
 * недель вперёд - у обоих.
 */
export const AiFields = ({
  screen,
  options,
}: {
  screen: ReturnType<typeof useSourceForm>
  options: CalendarOptionsWire
}) => {
  const { t } = useTranslation()
  const { form, update } = screen
  const profiles =
    options.browsers.find((one) => one.connectorId === form.connectorId)?.profiles ?? []

  return (
    <>
      {form.kind === 'ai-browser' && (
        <>
          <Section size="sm" title={t('calendarSources.form.profile')}>
            {profiles.length === 0 ? (
              <p className={styles.note}>{t('calendarSources.form.noProfiles')}</p>
            ) : (
              <OptionList
                label={t('calendarSources.form.profile')}
                options={profiles.map((one) => ({ value: one.id, label: one.label }))}
                isSelected={(id) => id === form.profile}
                onSelect={(profile) => update({ profile })}
              />
            )}
          </Section>
          <TextField
            size="touch"
            type="url"
            label={t('calendarSources.form.pageUrl')}
            placeholder="https://"
            value={form.url}
            onChange={(url) => update({ url })}
          />
          <Switch
            label={t('calendarSources.form.allowClicks')}
            description={t('calendarSources.form.allowClicksNote')}
            checked={form.allowClicks}
            onChange={(allowClicks) => update({ allowClicks })}
          />
          <Section size="sm" title={t('calendarSources.form.signIn')}>
            <OptionList
              label={t('calendarSources.form.signIn')}
              options={[
                { value: NO_SIGN_IN, label: t('calendarSources.form.signInNone') },
                ...options.signIns.map((one) => ({ value: one.id, label: one.title })),
              ]}
              isSelected={(id) => id === form.signIn}
              onSelect={(signIn) => update({ signIn })}
            />
          </Section>
        </>
      )}
      {form.kind === 'ai-screen' && (
        <TextField
          size="touch"
          label={t('calendarSources.form.app')}
          placeholder={t('calendarSources.form.appPlaceholder')}
          value={form.app}
          maxLength={80}
          onChange={(app) => update({ app })}
        />
      )}
      <TextArea
        label={t('calendarSources.form.instructions')}
        placeholder={t('calendarSources.form.instructionsPlaceholder')}
        value={form.instructions}
        maxLength={2000}
        onChange={(instructions) => update({ instructions })}
      />
      <Section size="sm" title={t('calendarSources.form.weeks')}>
        <OptionList
          label={t('calendarSources.form.weeks')}
          options={WEEKS.map((weeks) => ({
            value: String(weeks),
            label: t('calendarSources.form.weeksN', { count: weeks }),
          }))}
          isSelected={(value) => value === String(form.weeksAhead)}
          onSelect={(value) => update({ weeksAhead: Number(value) })}
        />
      </Section>
    </>
  )
}
