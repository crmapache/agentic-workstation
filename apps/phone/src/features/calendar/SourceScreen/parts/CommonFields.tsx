import clsx from 'clsx'
import { useTranslation } from 'react-i18next'

import { Section } from '@agentic-workstation/ui/Section'
import { Switch } from '@agentic-workstation/ui/Switch'
import { TextField } from '@agentic-workstation/ui/TextField'

import type { useSourceForm } from '../SourceScreen.hooks'
import styles from '../SourceScreen.module.scss'
import { SOURCE_COLORS } from '../SourceScreen.utils'

/** Имя, цвет (кружками под палец, цвета - токены календаря), видимость и счёт в накладках. */
export const CommonFields = ({ screen }: { screen: ReturnType<typeof useSourceForm> }) => {
  const { t } = useTranslation()
  const { form, update } = screen

  return (
    <>
      <TextField
        size="touch"
        label={t('calendarSources.form.name')}
        value={form.name}
        maxLength={80}
        onChange={(name) => update({ name })}
      />
      <Section size="sm" title={t('calendarSources.form.color')}>
        <div
          role="radiogroup"
          aria-label={t('calendarSources.form.color')}
          className={styles.colors}>
          {SOURCE_COLORS.map((color) => (
            <button
              key={color}
              type="button"
              role="radio"
              aria-checked={form.color === color}
              aria-label={t('calendarSources.form.colorN', { index: color + 1 })}
              className={clsx(styles.swatch, styles[`tone${color}`])}
              onClick={() => update({ color })}>
              <span className={styles.dot} />
            </button>
          ))}
        </div>
      </Section>
      <Switch
        label={t('calendarSources.form.visible')}
        checked={form.visible}
        onChange={(visible) => screen.toggle({ visible })}
      />
      <Switch
        label={t('calendarSources.form.inOverlaps')}
        description={t('calendarSources.form.inOverlapsNote')}
        checked={form.inOverlaps}
        onChange={(inOverlaps) => screen.toggle({ inOverlaps })}
      />
    </>
  )
}
