import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { NoteLine } from '@agentic-workstation/ui/NoteLine'

import { usePutPanelState } from '../panel-state.hooks'
import { formatClock } from '../UserMessage/UserMessage.utils'
import { invoke } from '../../../lib/ipc'
import { useNow } from '../../../lib/now.hooks'
import { useClockFormat } from '../../../state/ide-prefs.queries'
import { CARRY_ON_TICK_MS } from './CarryOnRow.constants'
import type { CarryOnRowProps } from './CarryOnRow.types'

/**
 * План продолжить разговор после лимита - служебной строкой в конце ленты (как в ACC): Panel,
 * когда панель продолжит сама (или попробует, если лимит не сказал), и «Don't continue». Тон
 * акцента, а не предупреждения: ничего не сломано, панель говорит, что сделает. Над идущим
 * ходом и после своего срока строки нет.
 */
export const CarryOnRow = ({ conversation }: CarryOnRowProps) => {
  const { t } = useTranslation()
  const clockFormat = useClockFormat()
  const put = usePutPanelState('claude')
  const plan = conversation.carryOn
  const now = useNow(plan !== undefined, CARRY_ON_TICK_MS)

  if (!plan || conversation.status !== 'idle' || plan.until <= now) return null

  const clock = formatClock(plan.until, clockFormat)

  const handleCancel = () =>
    void put(invoke('claudePanel:cancelCarryOn', { conversationId: conversation.id }))

  return (
    <NoteLine
      label={t('agentPanel.carryOn.label')}
      tone="accent"
      action={
        <Button size="sm" variant="ghost" onClick={handleCancel}>
          {t('agentPanel.carryOn.cancel')}
        </Button>
      }>
      {plan.guess
        ? t('agentPanel.carryOn.guessed', { clock })
        : t('agentPanel.carryOn.planned', { clock })}
    </NoteLine>
  )
}
