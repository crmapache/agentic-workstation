import { MessageCircleQuestion } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { Notice } from '@agentic-workstation/ui/Notice'

import type { PendingOf, PendingCardProps } from '../PendingCard.types'
import { Dock } from '../../../../shell/Dock/Dock'
import { QuestionFields } from '../../../../shell/QuestionFields/QuestionFields'
import { useQuestionAnswers } from '../../../../shell/QuestionFields/QuestionFields.hooks'

/**
 * Вопрос модели с вариантами: один или несколько, или свой ответ словами. Урезанный по дороге (сами
 * вопросы больше кадра) - без ответа с телефона: ответ ложится по тексту вопроса, а его здесь нет;
 * закрыть его, не отвечая, можно и тогда.
 */
export const QuestionCard = ({
  pending,
  pendingCount,
  busy,
  onDecide,
  onDismiss,
}: PendingCardProps & { pending: PendingOf<'question'> }) => {
  const { t } = useTranslation()
  const state = useQuestionAnswers(pending.questions)

  const handleAnswer = () =>
    onDecide(pending.requestId, { kind: 'question', answers: state.answers })

  return (
    <Dock
      icon={MessageCircleQuestion}
      title={t('pending.question.title')}
      description={pendingCount > 1 ? t('pending.more', { count: pendingCount - 1 }) : undefined}
      actions={
        <>
          <Button
            size="touch"
            variant="ghost"
            disabled={busy}
            onClick={() => onDismiss(pending.requestId)}>
            {t('pending.question.dismiss')}
          </Button>
          <Button
            size="touch"
            variant="primary"
            disabled={busy || pending.truncated || !state.ready}
            onClick={handleAnswer}>
            {t('pending.question.send')}
          </Button>
        </>
      }>
      {pending.truncated && (
        <Notice tone="warning" role="note">
          {t('pending.questionCut')}
        </Notice>
      )}
      <QuestionFields questions={pending.questions} state={state} />
    </Dock>
  )
}
