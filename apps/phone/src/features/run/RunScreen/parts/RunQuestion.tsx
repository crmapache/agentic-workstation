import { useState } from 'react'
import { MessageCircleQuestion } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { RunQuestionWire } from '@agentic-workstation/remote-protocol/wire-types'
import { Button } from '@agentic-workstation/ui/Button'
import { TextField } from '@agentic-workstation/ui/TextField'

import styles from '../RunScreen.module.scss'
import { AskText } from '../../../../shell/AskText/AskText'
import { CutNote } from '../../../../shell/CutNote/CutNote'
import { Dock } from '../../../../shell/Dock/Dock'
import { OptionList } from '../../../../shell/OptionList/OptionList'
import { PathText } from '../../../../shell/PathText/PathText'

/**
 * Вопрос головы сценария над полем, как вопрос хода в разговоре: варианты - списком, свои слова
 * заменяют выбор; без вариантов это разрешение - разрешить или отказать, со словами или без. Как
 * в окне прогона IDE и при любой длине вызова (ADR 0307): длинный свёрнут, урезанный - с плашкой.
 * Заголовок разрешения - первая строка команды: когда вызов с неё и начинается, второй раз её нет.
 */
export const RunQuestion = ({
  question,
  busy,
  onAnswer,
}: {
  question: RunQuestionWire
  busy: boolean
  onAnswer: (allow: boolean, text: string) => void
}) => {
  const { t } = useTranslation()
  const [text, setText] = useState('')
  const [picked, setPicked] = useState('')
  const isPermission = question.options.length === 0
  const title = question.title || question.tool
  const isTitled = !isPermission || !question.detail.startsWith(title)
  const answer = text.trim() || picked

  const handleAnswer = (allow: boolean, words: string) => {
    onAnswer(allow, words)
    setText('')
  }

  return (
    <Dock
      icon={MessageCircleQuestion}
      title={t('run.question.title')}
      description={question.tool || undefined}
      actions={
        isPermission ? (
          <>
            <Button
              size="touch"
              variant="danger"
              disabled={busy}
              onClick={() => handleAnswer(false, text.trim())}>
              {t('run.question.refuse')}
            </Button>
            <Button
              size="touch"
              variant="primary"
              disabled={busy}
              onClick={() => handleAnswer(true, text.trim())}>
              {t('run.question.allow')}
            </Button>
          </>
        ) : (
          <Button
            size="touch"
            variant="primary"
            disabled={busy || !answer}
            onClick={() => handleAnswer(true, answer)}>
            {t('run.question.send')}
          </Button>
        )
      }>
      {isPermission && question.truncated && <CutNote />}
      {isTitled && (
        <p className={styles.questionTitle}>
          <PathText text={title} />
        </p>
      )}
      {isPermission && question.detail && <AskText text={question.detail} />}
      {!isPermission && (
        <OptionList
          label={title}
          options={question.options.map((option) => ({ value: option, label: option }))}
          isSelected={(option) => option === picked}
          disabled={busy}
          onSelect={setPicked}
        />
      )}
      <TextField
        size="touch"
        label={t('run.question.words')}
        placeholder={t(
          isPermission ? 'run.question.wordsPlaceholder' : 'run.question.ownPlaceholder',
        )}
        value={text}
        onChange={setText}
      />
    </Dock>
  )
}
