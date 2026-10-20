import { useTranslation } from 'react-i18next'

import { Button } from '@amazing-ide/ui/Button'
import { Dialog } from '@amazing-ide/ui/Dialog'

import { useOverlayDesk } from '../ScenarioOverlay.hooks'
import styles from '../ScenarioOverlay.module.scss'
import type { ConfirmScenarioProps } from '../ScenarioOverlay.types'

/**
 * Вопрос перед необратимым (Confirm в ACC): удалить сценарий, прогон или час, остановить прогон,
 * очистить очередь. Одна запись очереди снимается без вопроса - её вернуть одним нажатием, а
 * очередь целиком - ночь работы, которую вернуть неоткуда.
 */
export const ConfirmScenario = ({ project, what, waiting }: ConfirmScenarioProps) => {
  const { t } = useTranslation()
  const { actions, close } = useOverlayDesk(project)
  const subject =
    what.kind === 'deleteScenario'
      ? what.scenario.name
      : what.kind === 'clearQueue'
        ? t('claudeCode.scenarios.forms.confirm.clearQueue.subject', { count: waiting })
        : what.name

  const handleSubmit = () => {
    if (what.kind === 'deleteScenario') void actions.remove(what.scenario.id, what.scenario.scope)
    if (what.kind === 'deleteRun') void actions.deleteRun(what.runId)
    if (what.kind === 'deleteHour') void actions.unschedule(what.scheduleId)
    if (what.kind === 'stopRun') actions.control(what.runId, 'stop')
    if (what.kind === 'clearQueue') void actions.queue({ kind: 'clear' })

    close()
  }

  return (
    <Dialog
      open
      title={t(`claudeCode.scenarios.forms.confirm.${what.kind}.title`)}
      onSubmit={handleSubmit}
      onClose={close}
      actions={
        <>
          <Button onClick={close}>{t('claudeCode.scenarios.forms.cancel')}</Button>
          <Button type="submit" variant="primary">
            {t(`claudeCode.scenarios.forms.confirm.${what.kind}.submit`)}
          </Button>
        </>
      }>
      {subject && <div className={styles.subject}>{subject}</div>}
      <div>{t(`claudeCode.scenarios.forms.confirm.${what.kind}.note`)}</div>
    </Dialog>
  )
}
