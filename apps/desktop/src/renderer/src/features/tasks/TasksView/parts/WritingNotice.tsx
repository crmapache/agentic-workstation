import { WandSparkles, TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { Notice } from '@agentic-workstation/ui/Notice'

import styles from '../TasksView.module.scss'
import type { WritingNoticeProps } from '../TasksView.types'
import { useTaskActions } from '../../tasks.actions'
import { useTaskWords } from '../../tasks.hooks'
import { useTasksStore } from '../../tasks.store'
import { WritingClock } from './WritingClock'

/**
 * Задание, которое ИИ пишет в фоне (ADR 0213), - плашкой над заданиями проекта: подпись с часами,
 * под ней слова человека, Cancel гасит вопрос модели. Отказ - той же плашкой красным: Try again
 * теми же словами, Edit открывает их в окне нового задания (переписать или заполнить руками),
 * крестик убирает.
 */
export const WritingNotice = ({ writing }: WritingNoticeProps) => {
  const { t } = useTranslation()
  const words = useTaskWords()
  const actions = useTaskActions()
  const rewrite = useTasksStore((state) => state.rewrite)
  // Слова человека - строка подробности под текстом плашки: кнопки стоят у первой строки (ADR
  // 0212), а не в ряду с ней, и замер выравнивания их не сравнивает.
  const said = (
    <span
      className={styles.said}
      data-align-ignore="detail line under the plaque text; actions sit on the first line (ADR 0212)">
      {writing.description}
    </span>
  )
  const handleDrop = () => void actions.dropWriting(writing.id)
  const handleRetry = () => void actions.retryWriting(writing.id)
  const handleEdit = () => rewrite(writing)

  if (!writing.failure) {
    return (
      <Notice
        tone="info"
        icon={WandSparkles}
        detail={said}
        actions={
          <Button variant="tinted" size="sm" onClick={handleDrop}>
            {t('tasks.writing.cancel')}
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
      label={t('tasks.writing.failed')}
      detail={said}
      actions={
        <>
          <Button variant="tinted" size="sm" onClick={handleRetry}>
            {t('tasks.writing.retry')}
          </Button>
          <Button variant="tinted" size="sm" onClick={handleEdit}>
            {t('tasks.writing.edit')}
          </Button>
        </>
      }
      closeLabel={t('tasks.writing.dismiss')}
      onClose={handleDrop}>
      {words.writingFailure(writing.failure)}
    </Notice>
  )
}
