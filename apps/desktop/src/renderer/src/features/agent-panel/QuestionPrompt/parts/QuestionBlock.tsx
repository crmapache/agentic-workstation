import type { KeyboardEvent } from 'react'
import { PenLine } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@agentic-workstation/ui/Badge'
import { Menu } from '@agentic-workstation/ui/Menu'
import { MenuItem } from '@agentic-workstation/ui/MenuItem'
import { TextField } from '@agentic-workstation/ui/TextField'

import { MAX_DIGIT_KEYS } from '../QuestionPrompt.constants'
import styles from '../QuestionPrompt.module.scss'
import type { QuestionBlockProps } from '../QuestionPrompt.types'
import { plainText } from '../../draft.utils'
import { OwnAnswerField } from './OwnAnswerField'

/** Цифра варианта справа: десятый и дальше - без неё. */
const digitOf = (position: number) => (position < MAX_DIGIT_KEYS ? String(position + 1) : undefined)

/**
 * Один вопрос: метка, текст и варианты с отметкой - кружок для одного ответа, квадрат
 * для нескольких - и цифрой справа. «Other» - на следующей цифре, открывает поле своего
 * ответа - поле с чипами, как у сообщения (вставленный файл - чипом в место каретки); у
 * нескольких вариантов снимается, как соседние галочки, и закрывает его. Вопрос
 * без вариантов - сразу поле; где свой ответ не принимают, «Other» нет; секретный ответ -
 * обычное поле с точками вместо букв.
 */
export const QuestionBlock = ({
  projectId,
  question,
  index,
  draft,
  isKeyed,
  grabsFocus,
  onPick,
  onOther,
  onOwnAnswer,
  onOwnEnter,
  onFocus,
}: QuestionBlockProps) => {
  const { t } = useTranslation()
  const selection = question.multiSelect ? 'multiple' : 'single'
  const picks = draft.picks[index] ?? []
  const ownOnly = question.options.length === 0
  const own = draft.custom[index] ?? (ownOnly ? [] : undefined)

  const handleSecretKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return

    event.preventDefault()
    onOwnEnter()
  }

  return (
    <div className={styles.question} data-keyed={isKeyed || undefined} data-question-index={index}>
      {(question.header || question.multiSelect) && (
        <div className={styles.questionHead}>
          {question.header && (
            <Badge tone="info" variant="soft">
              {question.header}
            </Badge>
          )}
          {question.multiSelect && (
            <span className={styles.pickAny}>{t('agentPanel.question.pickAny')}</span>
          )}
        </div>
      )}
      <div className={styles.questionText}>{question.question}</div>
      {!ownOnly && (
        <Menu label={question.question}>
          {question.options.map((option, position) => (
            <MenuItem
              key={option.label}
              selection={selection}
              checked={picks.includes(option.label)}
              label={option.label}
              description={option.description || undefined}
              // Описание варианта - то, ради чего его выбирают: читается целиком, а не обрезком.
              wrapDescription
              hint={isKeyed ? digitOf(position) : undefined}
              onSelect={() => onPick(option.label)}
            />
          ))}
          {question.other !== false && (
            <MenuItem
              icon={PenLine}
              selection={selection}
              // Раскладка строки - как у соседей с описанием: отметка и цифра на той же линии.
              wrapDescription
              checked={own !== undefined}
              label={t('agentPanel.question.other')}
              hint={isKeyed ? digitOf(question.options.length) : undefined}
              onSelect={onOther}
            />
          )}
        </Menu>
      )}
      {own !== undefined && question.secret && (
        <TextField
          label={t('agentPanel.question.other')}
          hideLabel
          autoFocus={grabsFocus || ownOnly}
          type="password"
          value={plainText(own)}
          placeholder={t('agentPanel.question.otherPlaceholder')}
          onChange={(value) => onOwnAnswer(value ? [{ kind: 'text', value }] : [])}
          onKeyDown={handleSecretKeyDown}
          onFocus={onFocus}
          data-own-answer
        />
      )}
      {own !== undefined && !question.secret && (
        <OwnAnswerField
          projectId={projectId}
          tokens={own}
          label={t('agentPanel.question.other')}
          placeholder={t('agentPanel.question.otherPlaceholder')}
          autoFocus={grabsFocus || ownOnly}
          onChange={onOwnAnswer}
          onEnter={onOwnEnter}
          onFocus={onFocus}
        />
      )}
    </div>
  )
}
