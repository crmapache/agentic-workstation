import { useRef, useEffect } from 'react'
import { useTranslation } from 'react-i18next'

import { TextArea } from '@agentic-workstation/ui/TextArea'
import { TextField } from '@agentic-workstation/ui/TextField'

import styles from '../CardModal.module.scss'
import type { CardFieldsProps } from '../CardModal.types'
import { SubtaskEditor } from '../../SubtaskEditor/SubtaskEditor'
import { WaitsForField } from '../../WaitsForField/WaitsForField'
import { AutoRunField } from './AutoRunField'
import { DueFields } from './DueFields'
import { PriorityField } from './PriorityField'
import { RepeatField } from './RepeatField'
import { ScenarioFields } from './ScenarioFields'
import { StatusField } from './StatusField'

/**
 * Карточка в правке: заголовок, подзаголовок, описание, у новой - подзадачи (ADR 0296), срок с повтором, приоритет, статус, чего
 * она ждёт (ADR 0230, 0274), сценарий с его полями и запуск в срок. Закрытая карточка (ADR 0110) правит
 * только текст и статус (ADR 0215): остальное выключено группами. Правку начали с чтения - фокус
 * сразу в заголовок.
 */
export const CardFields = ({
  form,
  drafts,
  draftActions,
  scenarios,
  board,
  card,
  today,
  now,
  isLocked,
}: CardFieldsProps) => {
  const { t } = useTranslation()
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    root.current?.querySelector<HTMLElement>('[data-autofocus]')?.focus()
  }, [])

  return (
    <div ref={root} className={styles.body}>
      <TextField
        data-autofocus
        label={t('tracker.cardModal.title')}
        value={form.title}
        onChange={(value) => form.set('title', value)}
      />
      <TextField
        label={t('tracker.cardModal.subtitle')}
        value={form.subtitle}
        onChange={(value) => form.set('subtitle', value)}
      />
      <TextArea
        resizable
        label={t('tracker.cardModal.description')}
        value={form.description}
        onChange={(value) => form.set('description', value)}
      />
      {!card && <SubtaskEditor subtasks={drafts} actions={draftActions} today={today} />}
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
        <WaitsForField
          value={form.blockedBy}
          obstacles={form.obstacles}
          board={board}
          card={card}
          onChange={(value) => form.set('blockedBy', value)}
          onObstacles={(value) => form.set('obstacles', value)}
        />
      </fieldset>
      <fieldset disabled={isLocked} className={styles.group}>
        <ScenarioFields form={form} scenarios={scenarios} />
        {form.scenario && <AutoRunField form={form} card={card} now={now} />}
      </fieldset>
    </div>
  )
}
