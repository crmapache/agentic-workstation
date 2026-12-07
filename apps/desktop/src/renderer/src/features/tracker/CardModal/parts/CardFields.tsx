import { useRef, useEffect } from 'react'
import { useTranslation } from 'react-i18next'

import { TextArea } from '@agentic-workstation/ui/TextArea'
import { TextField } from '@agentic-workstation/ui/TextField'

import styles from '../CardModal.module.scss'
import type { CardFieldsProps } from '../CardModal.types'
import { AutoRunField } from './AutoRunField'
import { DueFields } from './DueFields'
import { PriorityField } from './PriorityField'
import { RepeatField } from './RepeatField'
import { ScenarioFields } from './ScenarioFields'
import { StatusField } from './StatusField'

/**
 * Карточка в правке: заголовок, подзаголовок, описание, срок с повтором, приоритет, статус,
 * сценарий с его полями и запуск в срок. Закрытая карточка (ADR 0110) правит только описание и
 * статус: остальное выключено группами. Правку начали с чтения - фокус сразу в заголовок.
 */
export const CardFields = ({ form, scenarios, card, today, now, isLocked }: CardFieldsProps) => {
  const { t } = useTranslation()
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    root.current?.querySelector<HTMLElement>('[data-autofocus]')?.focus()
  }, [])

  return (
    <div ref={root} className={styles.body}>
      <fieldset disabled={isLocked} className={styles.group}>
        <TextField
          data-autofocus={!isLocked || undefined}
          label={t('tracker.cardModal.title')}
          value={form.title}
          onChange={(value) => form.set('title', value)}
        />
        <TextField
          label={t('tracker.cardModal.subtitle')}
          value={form.subtitle}
          onChange={(value) => form.set('subtitle', value)}
        />
      </fieldset>
      <TextArea
        resizable
        label={t('tracker.cardModal.description')}
        value={form.description}
        onChange={(value) => form.set('description', value)}
      />
      <fieldset disabled={isLocked} className={styles.group}>
        <DueFields form={form} today={today} />
        <RepeatField form={form} today={today} now={now} />
      </fieldset>
      <div className={styles.row}>
        <fieldset disabled={isLocked} className={styles.group}>
          <PriorityField form={form} />
        </fieldset>
        <StatusField form={form} />
      </div>
      <fieldset disabled={isLocked} className={styles.group}>
        <ScenarioFields form={form} scenarios={scenarios} />
        {form.scenario && <AutoRunField form={form} card={card} now={now} />}
      </fieldset>
    </div>
  )
}
