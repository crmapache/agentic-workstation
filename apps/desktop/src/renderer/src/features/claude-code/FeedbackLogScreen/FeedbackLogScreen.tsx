import { Copy, Check } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@amazing-ide/ui/Button'

import type { MenuScreenProps } from '../claude.types'
import { useCopy } from '../clipboard.hooks'
import { useFeedbackReport } from '../feedback.queries'
import { shortTitle } from '../feedback.utils'
import { PanelScreen } from '../PanelScreen/PanelScreen'
import styles from './FeedbackLogScreen.module.scss'

/**
 * «Что уйдёт» (Feedback → See exactly what gets attached): отладочный отчёт целиком, слово
 * в слово, до отправки. Простой моноширинный текст и ничего больше: любая красивая
 * отрисовка рождала бы вопрос, что она опустила, а ценность экрана в том, что не опущено
 * ничего. Строится заново при каждом открытии.
 */
export const FeedbackLogScreen = ({ conversation }: MenuScreenProps) => {
  const { t } = useTranslation()
  const { data: report, isError } = useFeedbackReport(conversation?.id ?? null)
  const { isCopied, copy } = useCopy()
  const tab = conversation?.title ? shortTitle(conversation.title) : ''

  return (
    <PanelScreen
      title={t('claudeCode.menu.titles.feedbackLog.title')}
      actions={
        report !== undefined && (
          <Button
            size="sm"
            variant="ghost"
            icon={isCopied ? Check : Copy}
            onClick={() => copy(report)}>
            {isCopied ? t('claudeCode.feedback.copied') : t('claudeCode.feedback.copy')}
          </Button>
        )
      }>
      <p className={styles.note}>
        {tab
          ? t('claudeCode.feedback.reportNote', { tab })
          : t('claudeCode.feedback.reportNoteNoTab')}
      </p>
      {report !== undefined ? (
        <pre className={styles.report}>{report}</pre>
      ) : (
        <p className={styles.note}>
          {isError ? t('claudeCode.feedback.reportFailed') : t('claudeCode.feedback.building')}
        </p>
      )}
    </PanelScreen>
  )
}
