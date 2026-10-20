import { useTranslation } from 'react-i18next'

import { answersOf, missingInputs } from '@shared/claude-scenario-rules'
import { SCENARIO_REPEATS } from '@shared/claude-scenarios'

import { Button } from '@amazing-ide/ui/Button'
import { Tabs } from '@amazing-ide/ui/Tabs'

import { useOverlayDesk } from '../ScenarioOverlay.hooks'
import styles from '../ScenarioOverlay.module.scss'
import type { WhenFormProps } from '../ScenarioOverlay.types'
import { WEEKDAYS, weekdayName } from '../../scenarios-hours.utils'
import type { ScheduledHour } from '../../scenarios.types'
import { ScenarioOverlayCard } from '../../ScenarioOverlayCard/ScenarioOverlayCard'
import { HourPicker } from './HourPicker'
import { InputFields } from './InputFields'

/**
 * Отложенный запуск (WhenForm в ACC): во сколько, как часто и ответы на вопросы сценария - в
 * назначенный час за клавиатурой никого нет. Сверху сказано, добавляется час или правится: у
 * сценария их сколько угодно, и «сохранить» либо заводит четвёртый, либо меняет третий.
 */
export const WhenForm = ({ project, over }: WhenFormProps) => {
  const { t } = useTranslation()
  const { actions, close, setOver } = useOverlayDesk(project)
  const { scenario, scheduleId, hour, values } = over
  const isMissing = missingInputs(scenario, values).length > 0
  const asksSomething = scenario.inputs.some((input) => input.name.trim())
  const repeats = SCENARIO_REPEATS.map((id) => ({
    id,
    label: t(`claudeCode.scenarios.forms.when.repeats.${id}`),
  }))
  const weekdays = WEEKDAYS.map((weekday) => ({ id: String(weekday), label: weekdayName(weekday) }))

  const handleHour = (next: ScheduledHour) => setOver({ ...over, hour: next })

  const handleRepeat = (repeat: ScheduledHour['repeat']) => handleHour({ ...hour, repeat })

  const handleWeekday = (weekday: string) => handleHour({ ...hour, weekday: Number(weekday) })

  const handleValues = (next: Record<string, string>) => setOver({ ...over, values: next })

  const handleSet = () => {
    if (isMissing) return

    void actions.schedule({
      scenarioId: scenario.id,
      scope: scenario.scope,
      scheduleId,
      at: hour.at,
      repeat: hour.repeat,
      weekday: hour.weekday,
      inputs: answersOf(scenario, values),
    })
    close()
  }

  return (
    <ScenarioOverlayCard
      title={t('claudeCode.scenarios.forms.when.title')}
      subtitle={
        scheduleId
          ? t('claudeCode.scenarios.forms.when.changing', { name: scenario.name })
          : t('claudeCode.scenarios.forms.when.adding', { name: scenario.name })
      }
      note={t('claudeCode.scenarios.forms.when.needsIde')}
      actions={
        <>
          <Button onClick={close}>{t('claudeCode.scenarios.forms.cancel')}</Button>
          <Button type="submit" variant="primary" disabled={isMissing} autoFocus={!asksSomething}>
            {t('claudeCode.scenarios.forms.when.submit')}
          </Button>
        </>
      }
      onSubmit={handleSet}
      onClose={close}>
      <HourPicker hour={hour} onChange={handleHour} />

      <div className={styles.field}>
        <span className={styles.fieldCaption}>{t('claudeCode.scenarios.forms.when.repeat')}</span>
        <Tabs
          label={t('claudeCode.scenarios.forms.when.repeat')}
          items={repeats}
          value={hour.repeat}
          onChange={handleRepeat}
        />
      </div>

      {hour.repeat === 'weekly' && (
        <div className={styles.field}>
          <span className={styles.fieldCaption}>{t('claudeCode.scenarios.forms.when.onDay')}</span>
          <Tabs
            label={t('claudeCode.scenarios.forms.when.onDay')}
            items={weekdays}
            value={String(hour.weekday)}
            onChange={handleWeekday}
          />
        </div>
      )}

      {asksSomething && (
        <div className={styles.asks}>
          <span className={styles.caption}>{t('claudeCode.scenarios.forms.when.asksFor')}</span>
          <InputFields scenario={scenario} values={values} onChange={handleValues} />
          <p className={styles.hint}>{t('claudeCode.scenarios.forms.when.answeredNow')}</p>
        </div>
      )}
    </ScenarioOverlayCard>
  )
}
