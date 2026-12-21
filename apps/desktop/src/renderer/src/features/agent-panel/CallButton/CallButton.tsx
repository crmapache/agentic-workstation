import { AudioLines } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { isWalkthroughReady } from '@shared/walkthrough'

import { IconButton } from '@agentic-workstation/ui/IconButton'

import { useActionNoticeStore } from '../../../state/action-notice.store'
import { useConnectors } from '../../../state/connectors.queries'
import { usePanelProvider } from '../../../state/panel-provider.context'
import { useVoice, useStartVoiceCall, useVoiceCallActions } from '../../../state/voice.queries'
import type { CallButtonProps } from './CallButton.types'
import { callButtonOf, callButtonLabelKey } from './CallButton.utils'

/**
 * Кнопка звонка в поле ввода (ADR 0140): голосовой звонок в этом же чате, а если в проекте готов
 * Walkthrough - в звонке можно попросить показать на экране. Значок - звуковая волна, а не
 * микрофон (ADR 0262): микрофон читался диктовкой и совпадал с кнопкой «выключить микрофон» в
 * звонке. Пока звонок идёт здесь, кнопка горит и кладёт трубку; звонок в другом чате или голос не
 * настроен - серая, почему - в подсказке.
 */
export const CallButton = ({ projectPath, conversationId }: CallButtonProps) => {
  const { t } = useTranslation()
  const provider = usePanelProvider()
  const connectors = useConnectors().data?.connectors
  const voice = useVoice()
  const { start, isStarting } = useStartVoiceCall()
  const actions = useVoiceCallActions(voice?.call?.id ?? '')
  const showNotice = useActionNoticeStore((state) => state.show)

  if (!voice) return null

  const canShow = connectors ? isWalkthroughReady(connectors, projectPath) : false
  const state = callButtonOf(voice, conversationId, canShow)
  const isHere = state.kind === 'here'

  const handleClick = async () => {
    if (isHere) return actions.end()

    const outcome = await start({ provider, projectPath, conversationId })

    if (!outcome.ok) showNotice({ tone: 'danger', title: t(`voice.refused.${outcome.reason}`) })
  }

  return (
    <IconButton
      icon={AudioLines}
      size="sm"
      label={t(callButtonLabelKey(state))}
      variant={isHere ? 'primary' : 'ghost'}
      active={isHere}
      busy={isStarting}
      disabled={state.kind === 'unavailable' || state.kind === 'elsewhere'}
      onClick={() => void handleClick()}
    />
  )
}
