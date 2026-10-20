import type { FormEvent } from 'react'
import { useState } from 'react'
import { MessageCircleQuestion } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@amazing-ide/ui/Button'
import { Card } from '@amazing-ide/ui/Card'
import { TextField } from '@amazing-ide/ui/TextField'

import styles from '../ScenarioRunView.module.scss'
import type { RunQuestionCardProps } from '../ScenarioRunView.types'
import { detailText } from '../../scenarios-run.utils'
import { useScenarioActions } from '../../scenarios.queries'

/**
 * Вопрос, на котором прогон стоит, - наверху, где начинают читать. Варианты - кнопками: что
 * предложили, то и нажимают. Аргументы вызова - только у разрешения (у вопроса с вариантами в
 * них то же, что уже стоит словами), и Refuse - только у него: «нет» на вопрос с вариантами
 * дошло бы до карточки как «никто не ответил».
 */
export const RunQuestionCard = ({ project, runId, question }: RunQuestionCardProps) => {
  const { t } = useTranslation()
  const actions = useScenarioActions(project)
  const [text, setText] = useState('')
  const isPermission = question.options.length === 0

  const answer = (allow: boolean, words: string) => {
    actions.answer(runId, allow, words)
    setText('')
  }

  const handleOption = (option: string) => () => answer(true, option)

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    if (isPermission || text.trim()) answer(true, text.trim())
  }

  const handleRefuse = () => answer(false, text.trim())

  return (
    <Card
      tone="accent"
      icon={MessageCircleQuestion}
      title={t('claudeCode.scenarios.run.question.title')}
      description={t('claudeCode.scenarios.run.question.nothingSpent')}>
      <div className={styles.question}>
        <div className={styles.questionTitle}>{question.title || question.tool}</div>
        {isPermission && question.detail && (
          <pre className={styles.questionDetail}>{detailText(question.detail)}</pre>
        )}
        {!isPermission && (
          <div className={styles.questionOptions}>
            {question.options.map((option) => (
              <Button key={option} size="sm" variant="primary" onClick={handleOption(option)}>
                {option}
              </Button>
            ))}
          </div>
        )}
        <form className={styles.questionAnswer} onSubmit={handleSubmit}>
          <div className={styles.questionField}>
            <TextField
              hideLabel
              label={t('claudeCode.scenarios.run.question.placeholder')}
              placeholder={t('claudeCode.scenarios.run.question.placeholder')}
              value={text}
              onChange={setText}
            />
          </div>
          {isPermission ? (
            <>
              <Button type="submit" size="sm" variant="primary">
                {t('claudeCode.scenarios.run.question.allow')}
              </Button>
              <Button type="button" size="sm" onClick={handleRefuse}>
                {t('claudeCode.scenarios.run.question.refuse')}
              </Button>
            </>
          ) : (
            <Button type="submit" size="sm" disabled={!text.trim()}>
              {t('claudeCode.scenarios.run.question.send')}
            </Button>
          )}
        </form>
      </div>
    </Card>
  )
}
