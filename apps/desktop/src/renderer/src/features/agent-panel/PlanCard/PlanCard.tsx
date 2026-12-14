import { memo } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { Card } from '@agentic-workstation/ui/Card'

import { useConversationActions } from '../conversation-actions.hooks'
import { useFeedScope, usePendingRequest } from '../feed-scope.context'
import { useFeedStore } from '../feed.store'
import { ElapsedTime } from '../ElapsedTime/ElapsedTime'
import { Markdown } from '../Markdown/Markdown'
import styles from './PlanCard.module.scss'
import type { PlanCardProps } from './PlanCard.types'
import { planSteps } from './PlanCard.utils'

/**
 * План в ленте, как в ACC: «PLAN READY · N steps», сам план и внизу решение - «Approve &
 * run» (дальше правки без вопросов) и «Keep planning». Решённый здесь план из ленты
 * уходит; агент перестал ждать - без кнопок, с пометкой. План из истории - запись. Плитка -
 * общая карточка тона accent (как в ACC - всегда, и у плана из истории).
 */
export const PlanCard = memo(({ tool }: PlanCardProps) => {
  const { t } = useTranslation()
  const { conversationId } = useFeedScope()
  const pending = usePendingRequest()
  const { respond } = useConversationActions()
  const isDecided = useFeedStore((store) => store.decidedPlans.has(tool.id))
  const decidePlan = useFeedStore((store) => store.decidePlan)
  const plan = tool.action.kind === 'plan' ? tool.action.plan : ''
  const steps = planSteps(plan)
  const request = pending?.kind === 'plan' && pending.toolUseId === tool.id ? pending : null
  const isWithdrawn = tool.status === 'interrupted' && tool.closedReason !== 'replay'

  const decide = (approved: boolean) => {
    if (!request) return

    decidePlan(tool.id)
    void respond(conversationId, request.requestId, {
      kind: 'plan',
      approved,
      acceptEdits: approved,
      feedback: '',
    })
  }

  const handleApprove = () => decide(true)

  const handleKeepPlanning = () => decide(false)

  if (isDecided) return null

  return (
    <Card
      size="sm"
      tone="accent"
      title={t('agentPanel.feed.plan.label')}
      hint={
        steps > 0 ? (
          <span className={styles.steps}>{t('agentPanel.feed.plan.steps', { count: steps })}</span>
        ) : undefined
      }
      footer={
        <>
          {request && (
            <>
              <Button variant="primary" size="sm" onClick={handleApprove}>
                {t('agentPanel.feed.plan.approve')}
              </Button>
              <Button variant="secondary" size="sm" onClick={handleKeepPlanning}>
                {t('agentPanel.feed.plan.keepPlanning')}
              </Button>
            </>
          )}
          {isWithdrawn && (
            <span className={styles.note}>{t('agentPanel.feed.plan.withdrawn')}</span>
          )}
          <span className={styles.spacer} />
          <ElapsedTime startedAt={tool.startedAt} endedAt={tool.endedAt} />
        </>
      }>
      <Markdown text={plan} />
    </Card>
  )
})

PlanCard.displayName = 'PlanCard'
