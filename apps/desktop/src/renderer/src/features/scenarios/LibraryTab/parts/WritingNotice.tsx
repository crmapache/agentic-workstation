import { WandSparkles, TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { Notice } from '@agentic-workstation/ui/Notice'

import styles from '../LibraryTab.module.scss'
import type { WritingNoticeProps } from '../LibraryTab.types'
import { useScenarioWritingActions } from '../../scenario-writings.actions'
import { useWritingFailureText } from '../../scenario-writings.hooks'
import { WritingClock } from './WritingClock'

/**
 * Сценарий, который ИИ пишет в фоне (ADR 0213), - плашкой над полками: подпись с часами, под ней
 * слова человека, Cancel гасит черновик. Отказ - той же плашкой красным: Try again теми же
 * словами, Edit открывает их в окне нового сценария (переписать или собрать самому), крестик
 * убирает.
 */
export const WritingNotice = ({ writing }: WritingNoticeProps) => {
  const { t } = useTranslation()
  const actions = useScenarioWritingActions()
  const failureText = useWritingFailureText()
  // Слова человека - строка подробности под текстом плашки: кнопки стоят у первой строки (ADR
  // 0212), а не в ряду с ней, и замер выравнивания их не сравнивает.
  const said = (
    <span
      className={styles.said}
      data-align-ignore="detail line under the plaque text; actions sit on the first line (ADR 0212)">
      {writing.description}
    </span>
  )
  const handleDrop = () => void actions.drop(writing.id)
  const handleRetry = () => void actions.retry(writing.id)
  const handleEdit = () => actions.rewrite(writing)

  if (!writing.failure) {
    return (
      <Notice
        tone="info"
        icon={WandSparkles}
        detail={said}
        actions={
          <Button variant="tinted" size="sm" onClick={handleDrop}>
            {t('scenarios.writing.cancel')}
          </Button>
        }>
        <WritingClock since={writing.since} />
      </Notice>
    )
  }

  return (
    <Notice
      tone="danger"
      role="alert"
      icon={TriangleAlert}
      label={t('scenarios.writing.failed')}
      detail={said}
      actions={
        <>
          <Button variant="tinted" size="sm" onClick={handleRetry}>
            {t('scenarios.writing.retry')}
          </Button>
          <Button variant="tinted" size="sm" onClick={handleEdit}>
            {t('scenarios.writing.edit')}
          </Button>
        </>
      }
      closeLabel={t('scenarios.writing.dismiss')}
      onClose={handleDrop}>
      {failureText(writing.failure)}
    </Notice>
  )
}
