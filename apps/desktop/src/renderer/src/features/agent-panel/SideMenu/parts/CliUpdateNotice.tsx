import type { ReactNode } from 'react'
import { CircleCheck, CircleArrowUp, TriangleAlert, SquareTerminal } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { CliUpdate } from '@shared/cli-updates'

import { Button } from '@agentic-workstation/ui/Button'
import { Notice } from '@agentic-workstation/ui/Notice'
import { ProgressBar } from '@agentic-workstation/ui/ProgressBar'

import styles from '../SideMenu.module.scss'
import { failureText } from '../SideMenu.utils'
import { useCliUpdateActions } from '../../cli-update.queries'
import { usePanelStore } from '../../panel.store'
import { useRunInTerminal } from '../../../../state/terminal-run.context'

/**
 * Новая версия CLI провайдера внизу корня бокового меню (ADR 0251, вариант A прототипа): плашка
 * тоном состояния. Есть версия - оранжевая с Update; идёт - серая, полоса без доли (установщики
 * долей не говорят) и последняя строка их вывода; встала - зелёная с крестиком; сбой - красная со
 * словами установщика, Retry и Run in terminal (там человек ответит на вопрос или пароль сам).
 */
export const CliUpdateNotice = ({ update }: { update: CliUpdate }) => {
  const { t } = useTranslation()
  const { run, dismiss } = useCliUpdateActions()
  const runInTerminal = useRunInTerminal()
  const closeMenu = usePanelStore((store) => store.closeMenu)
  const { installed, latest, line } = update
  let notice: ReactNode

  const handleTerminal = () => {
    closeMenu()
    void runInTerminal?.(update.command)
  }

  if (update.phase === 'available') {
    notice = (
      <Notice
        tone="accent"
        icon={CircleArrowUp}
        label={t('agentPanel.cliUpdate.availableLabel', { version: latest })}
        detail={t('agentPanel.cliUpdate.installed', { version: installed })}
        actions={
          <Button variant="tinted" size="sm" onClick={run}>
            {t('agentPanel.cliUpdate.update')}
          </Button>
        }>
        {t('agentPanel.cliUpdate.available')}
      </Notice>
    )
  } else if (update.phase === 'updating') {
    notice = (
      <Notice
        tone="neutral"
        label={t('agentPanel.cliUpdate.updatingLabel')}
        detail={
          <span className={styles.progress}>
            <ProgressBar label={t('agentPanel.cliUpdate.progress')} />
            <span className={styles.logLine}>{line || t('agentPanel.cliUpdate.starting')}</span>
          </span>
        }>
        {t('agentPanel.cliUpdate.updating', { version: latest })}
      </Notice>
    )
  } else if (update.phase === 'done') {
    notice = (
      <Notice
        tone="success"
        icon={CircleCheck}
        label={t('agentPanel.cliUpdate.doneLabel')}
        detail={t('agentPanel.cliUpdate.doneDetail')}
        closeLabel={t('agentPanel.cliUpdate.close')}
        onClose={dismiss}>
        {t('agentPanel.cliUpdate.done', { version: installed })}
      </Notice>
    )
  } else {
    notice = (
      <Notice
        tone="danger"
        icon={TriangleAlert}
        label={t('agentPanel.cliUpdate.failedLabel')}
        detail={<span className={styles.logWrap}>{failureText(line, t)}</span>}
        actionsBelow
        actions={
          <>
            <Button variant="tinted" size="sm" onClick={run}>
              {t('agentPanel.cliUpdate.retry')}
            </Button>
            {runInTerminal && (
              <Button variant="tinted" size="sm" icon={SquareTerminal} onClick={handleTerminal}>
                {t('agentPanel.cliUpdate.terminal')}
              </Button>
            )}
          </>
        }>
        {t('agentPanel.cliUpdate.failed', { version: installed })}
      </Notice>
    )
  }

  return <div className={styles.bottomNotice}>{notice}</div>
}
