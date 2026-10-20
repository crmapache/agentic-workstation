import type { ChangeEvent } from 'react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@amazing-ide/ui/Button'

import { useScenarioDraft } from '../ScenarioOverlay.hooks'
import styles from '../ScenarioOverlay.module.scss'
import type { NewScenarioFormProps } from '../ScenarioOverlay.types'
import { draftErrorCode } from '../../scenarios-forms.utils'
import { ScenarioOverlayCard } from '../../ScenarioOverlayCard/ScenarioOverlayCard'
import { ChoiceRows } from './ChoiceRows'
import { DraftWait } from './DraftWait'

/**
 * Новый сценарий начинается с фразы (NewScenarioForm в ACC): описать круг работ может кто угодно,
 * а заполнить этапы с карточками и слотами - почти никто. Рядом «соберу сам» - пустой редактор.
 * Пока модель пишет, поле не принимает нажатий, под ним идёт полоса, а крестик и Esc отменяют.
 */
export const NewScenarioForm = ({ project, canShare }: NewScenarioFormProps) => {
  const { t } = useTranslation()
  const fieldId = useId()
  const draft = useScenarioDraft(project, canShare)
  const { hub } = draft
  const isDrafting = hub.drafting !== null
  const errorCode = draftErrorCode(hub.draftError)
  const errorWords = errorCode
    ? t(`claudeCode.scenarios.forms.new.errors.${errorCode}`)
    : t('claudeCode.scenarios.forms.new.failed', { error: hub.draftError })
  const shelves = [
    {
      id: 'project' as const,
      label: t('claudeCode.scenarios.forms.new.inRepository'),
      note: canShare
        ? t('claudeCode.scenarios.forms.new.inRepositoryNote')
        : t('claudeCode.scenarios.forms.new.noRepository'),
      disabled: !canShare,
    },
    {
      id: 'user' as const,
      label: t('claudeCode.scenarios.forms.new.everyProject'),
      note: t('claudeCode.scenarios.forms.new.everyProjectNote'),
    },
  ]

  const handleChange = (event: ChangeEvent<HTMLTextAreaElement>) =>
    draft.describe(event.target.value)

  const handleWrite = () => void draft.write()

  const actions = isDrafting ? (
    <Button onClick={draft.cancel}>{t('claudeCode.scenarios.forms.cancel')}</Button>
  ) : (
    <>
      {/* Прежняя дверь - кнопкой рядом, а не выбором перед полем: решать тут нечего. */}
      <Button onClick={draft.byHand}>{t('claudeCode.scenarios.forms.new.byHand')}</Button>
      <Button type="submit" variant="primary" disabled={!hub.description.trim()}>
        {t('claudeCode.scenarios.forms.new.write')}
      </Button>
    </>
  )

  return (
    <ScenarioOverlayCard
      title={t('claudeCode.scenarios.forms.new.title')}
      subtitle={
        isDrafting
          ? t('claudeCode.scenarios.forms.new.reading')
          : t('claudeCode.scenarios.forms.new.subtitle')
      }
      actions={actions}
      onSubmit={handleWrite}
      onClose={draft.leave}>
      <div className={styles.section}>
        <label htmlFor={fieldId} className={styles.caption}>
          {t('claudeCode.scenarios.forms.new.what')}
        </label>
        {/* Enter здесь - перевод строки: круг работ описывают абзацами, отправляет кнопка. */}
        <textarea
          id={fieldId}
          rows={5}
          className={styles.area}
          value={hub.description}
          placeholder={t('claudeCode.scenarios.forms.new.placeholder')}
          disabled={isDrafting}
          spellCheck={false}
          autoFocus
          onChange={handleChange}
        />
        {hub.drafting ? (
          <DraftWait since={hub.drafting.since} />
        ) : (
          <p className={styles.hint}>{t('claudeCode.scenarios.forms.new.hint')}</p>
        )}
      </div>

      {hub.draftError && !isDrafting && (
        <p role="alert" className={styles.error}>
          {errorWords}
        </p>
      )}

      <ChoiceRows
        label={t('claudeCode.scenarios.forms.new.keptIn')}
        items={shelves}
        value={draft.scope}
        disabled={isDrafting}
        onChange={draft.choose}
      />
    </ScenarioOverlayCard>
  )
}
