import { useTranslation } from 'react-i18next'

import { TextArea } from '@agentic-workstation/ui/TextArea'

import styles from '../TaskModal.module.scss'
import type { AuthorPaneProps } from '../TaskModal.types'
import { useTaskWords } from '../../tasks.hooks'

/**
 * Вкладка «With AI»: человек говорит своими словами, что делать и когда, - ИИ пишет по ним имя,
 * текст для прогона и ритм в фоне, уже после того как окно закрылось (ADR 0213). Отказ прошлого
 * письма, открытый по Edit на плашке, - под полем красным, словами окна.
 */
export const AuthorPane = ({ description, failure, onDescribe }: AuthorPaneProps) => {
  const { t } = useTranslation()
  const words = useTaskWords()

  return (
    <div className={styles.author}>
      {/* Enter здесь - перевод строки: задание описывают абзацами, отправляет кнопка. */}
      <TextArea
        data-autofocus
        resizable
        label={t('tasks.form.author.what')}
        placeholder={t('tasks.form.author.placeholder')}
        value={description}
        error={failure ? words.writingFailure(failure) : undefined}
        onChange={onDescribe}
      />
    </div>
  )
}
