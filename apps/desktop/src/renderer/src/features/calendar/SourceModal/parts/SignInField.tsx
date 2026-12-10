import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { ChoiceField } from '@agentic-workstation/ui/ChoiceField'

import styles from '../SourceModal.module.scss'
import type { SourceFieldsProps } from '../SourceModal.types'
import { useCalendarSignIns } from '../../../../state/calendar.queries'
import { useLayoutStore } from '../../../../state/layout.store'

/**
 * Чем ИИ войдёт, если календарь разлогинен (ADR 0177): общая запись входа из Vault. Пароль ИИ
 * набирает ссылкой и не видит; запись без пароля погашена. Ушедшую из Vault запись видно, а не
 * молча подменяют на «не входить».
 */
export const SignInField = ({ form, onChange }: SourceFieldsProps) => {
  const { t } = useTranslation()
  const { data } = useCalendarSignIns()
  const entries = data?.entries ?? []
  const missing = form.signIn !== '' && !entries.some((entry) => entry.id === form.signIn)
  const options = [
    { value: '', label: t('calendar.form.signInNone') },
    ...entries.map((entry) => ({
      value: entry.id,
      label: entry.title,
      description: entry.hasPassword
        ? entry.sites.join(', ') || t('calendar.form.signInAnySite')
        : t('calendar.form.signInNoPassword'),
      disabled: !entry.hasPassword,
    })),
    ...(missing ? [{ value: form.signIn, label: t('calendar.form.signInMissing') }] : []),
  ]
  const note =
    data?.available === false
      ? 'calendar.form.signInNoVault'
      : entries.length === 0
        ? 'calendar.form.signInEmpty'
        : 'calendar.form.signInNote'

  return (
    <div className={styles.field}>
      <ChoiceField
        label={t('calendar.form.signIn')}
        value={form.signIn}
        options={options}
        onPick={(signIn) => onChange({ signIn })}
      />
      <span className={styles.note}>{t(note)}</span>
      {entries.length === 0 && data?.available !== false && (
        <div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => useLayoutStore.getState().showMainView('vault')}>
            {t('calendar.form.openVault')}
          </Button>
        </div>
      )}
    </div>
  )
}
