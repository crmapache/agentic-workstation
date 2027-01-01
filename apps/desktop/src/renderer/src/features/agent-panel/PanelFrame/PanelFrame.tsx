import { useState } from 'react'

import { useQueryClient } from '@tanstack/react-query'

import { AgentPanelView } from '../AgentPanelView/AgentPanelView'
import { PanelCrash } from '../PanelCrash/PanelCrash'
import { PanelOff } from '../PanelOff/PanelOff'
import { usePanelProvider } from '../../../state/panel-provider.context'
import { useIsProviderOff } from '../../../state/project-harness.queries'
import type { PanelFrameProps } from './PanelFrame.types'

/**
 * Панель провайдера целиком - за границей ошибок. «Reload the panel» собирает её заново:
 * зеркала данных главного процесса перечитываются (общее - под ключом провайдера, своё
 * провайдера - onReload), дерево монтируется с нуля, а окно IDE и разговоры (они в главном
 * процессе) остаются как были.
 */
export const PanelFrame = ({ onReload }: PanelFrameProps) => {
  const queryClient = useQueryClient()
  const provider = usePanelProvider()
  const isOff = useIsProviderOff(provider)
  const [generation, setGeneration] = useState(0)

  const handleReload = () => {
    void queryClient.resetQueries({ queryKey: ['agent', provider] })
    onReload?.()
    setGeneration((value) => value + 1)
  }

  // Провайдер без личного слоя не работает, а проект - только без него (ADR 0319).
  if (isOff) return <PanelOff />

  return (
    <PanelCrash key={generation} onReload={handleReload}>
      <AgentPanelView />
    </PanelCrash>
  )
}
