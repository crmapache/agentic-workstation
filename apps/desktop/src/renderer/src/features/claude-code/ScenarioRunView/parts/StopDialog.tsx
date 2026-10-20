import { useTranslation } from 'react-i18next'

import { Button } from '@amazing-ide/ui/Button'
import { Dialog } from '@amazing-ide/ui/Dialog'

import styles from '../ScenarioRunView.module.scss'
import type { StopDialogProps } from '../ScenarioRunView.types'

/**
 * «Stop the run?» перед стопом: карточка, что работает сейчас, обрывается, этапы после неё не
 * случатся. Имя с меткой - при двух прогонах одного сценария вопрос иначе был бы о любом из них.
 */
export const StopDialog = ({ subject, onStop, onClose }: StopDialogProps) => {
  const { t } = useTranslation()

  return (
    <Dialog
      open
      title={t('claudeCode.scenarios.run.stopTitle')}
      onSubmit={onStop}
      onClose={onClose}
      actions={
        <>
          <Button type="button" onClick={onClose}>
            {t('claudeCode.scenarios.run.cancel')}
          </Button>
          <Button type="submit" variant="primary">
            {t('claudeCode.scenarios.run.stop')}
          </Button>
        </>
      }>
      <div className={styles.stopSubject}>{subject}</div>
      <div className={styles.stopNote}>{t('claudeCode.scenarios.run.stopNote')}</div>
    </Dialog>
  )
}
