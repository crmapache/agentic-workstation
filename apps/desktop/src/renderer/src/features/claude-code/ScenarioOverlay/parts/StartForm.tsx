import { useTranslation } from 'react-i18next'

import { answersOf, missingInputs } from '@shared/claude-scenario-rules'

import { Button } from '@amazing-ide/ui/Button'

import { useOverlayDesk } from '../ScenarioOverlay.hooks'
import styles from '../ScenarioOverlay.module.scss'
import type { StartFormProps } from '../ScenarioOverlay.types'
import { useScenarioLive } from '../../scenarios.queries'
import { ScenarioOverlayCard } from '../../ScenarioOverlayCard/ScenarioOverlayCard'
import { InputFields } from './InputFields'

/**
 * Что сценарий спрашивает перед запуском (StartForm в ACC) - и ничего больше. Открывается
 * пустой: ответ прошлого прогона в поле читается как свой, и ночь работы уходила бы на
 * прошлонедельную задачу одним нажатием. Сколько прогонов уже идёт рядом - сказано до кнопки.
 */
export const StartForm = ({ project, over }: StartFormProps) => {
  const { t } = useTranslation()
  const { actions, close, setOver } = useOverlayDesk(project)
  const going = (useScenarioLive(project).data ?? []).length
  const { scenario, values } = over
  const isMissing = missingInputs(scenario, values).length > 0
  const asksSomething = scenario.inputs.some((input) => input.name.trim())

  const handleValues = (next: Record<string, string>) => setOver({ ...over, values: next })

  const handleRun = () => {
    if (isMissing) return

    // Вкладку прогона откроет главный процесс; отказ встанет плашкой над хабом.
    void actions.start(scenario.id, scenario.scope, answersOf(scenario, values))
    close()
  }

  return (
    <ScenarioOverlayCard
      title={t('claudeCode.scenarios.forms.start.title')}
      subtitle={scenario.name}
      note={going > 0 ? t('claudeCode.scenarios.forms.start.beside', { count: going }) : undefined}
      actions={
        <>
          <Button onClick={close}>{t('claudeCode.scenarios.forms.cancel')}</Button>
          {/* Спросить нечего - фокус на кнопке: Enter запускает, как в форме с полями. */}
          <Button type="submit" variant="primary" disabled={isMissing} autoFocus={!asksSomething}>
            {t('claudeCode.scenarios.forms.start.submit')}
          </Button>
        </>
      }
      onSubmit={handleRun}
      onClose={close}>
      {asksSomething ? (
        <InputFields scenario={scenario} values={values} onChange={handleValues} />
      ) : (
        <p className={styles.hint}>{t('claudeCode.scenarios.forms.asksNothing')}</p>
      )}
    </ScenarioOverlayCard>
  )
}
