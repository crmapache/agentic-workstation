import { useTranslation } from 'react-i18next'

import type { TaskRunWire } from '@agentic-workstation/remote-protocol/task-wire-types'
import { Button } from '@agentic-workstation/ui/Button'

import type { JobRunScreenState } from '../JobRunScreen.hooks'
import styles from '../JobRunScreen.module.scss'
import { runButtons } from '../../jobs.utils'
import { Composer } from '../../../../shell/Composer/Composer'

/**
 * Низ прогона, как подвал прогона в окне: идущему и спящему - стоп (спящему ещё «разбудить»),
 * кончившемуся - Continue (оборванному), Run again и «открыть в чате»; журнал - всегда; поле
 * «сказать заданию» - у прогона с разговором (идущему - следующим сообщением, спящему - пробуждением,
 * законченному - продолжением).
 */
export const RunFooter = ({ run, screen }: { run: TaskRunWire; screen: JobRunScreenState }) => {
  const { t } = useTranslation()
  const shown = runButtons(run)

  return (
    <div className={styles.footer}>
      <div className={styles.actions}>
        {shown.resume && (
          <Button
            size="touch"
            variant="primary"
            disabled={screen.busy}
            onClick={screen.handleResume}>
            {t('jobs.actions.resume')}
          </Button>
        )}
        {shown.wake && (
          <Button
            size="touch"
            variant="secondary"
            disabled={screen.busy}
            onClick={screen.handleWake}>
            {t('jobs.actions.wake')}
          </Button>
        )}
        {shown.stop && (
          <Button size="touch" variant="danger" disabled={screen.busy} onClick={screen.askStop}>
            {t('jobs.actions.stop')}
          </Button>
        )}
        {shown.again && (
          <Button
            size="touch"
            variant="secondary"
            disabled={screen.busy}
            onClick={screen.handleAgain}>
            {t('jobs.actions.again')}
          </Button>
        )}
        {shown.openChat && (
          <Button
            size="touch"
            variant="secondary"
            disabled={screen.busy}
            onClick={screen.handleOpenChat}>
            {t('jobs.actions.openChat')}
          </Button>
        )}
        {run.hasChat && (
          <Button size="touch" variant="ghost" onClick={screen.handleOpenLog}>
            {t('jobs.actions.openLog')}
          </Button>
        )}
      </div>
      {shown.tell && (
        <Composer
          draftKey={`job:${run.id}`}
          placeholder={t('jobs.run.tellPlaceholder')}
          sendLabel={t('jobs.run.tell')}
          allowAttachments={false}
          onSend={screen.handleTell}
        />
      )}
    </div>
  )
}
