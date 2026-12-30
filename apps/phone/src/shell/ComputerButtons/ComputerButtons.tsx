import { Play, Pause, Square } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { ComputerWire } from '@agentic-workstation/remote-protocol/desk-wire-types'
import { IconButton } from '@agentic-workstation/ui/IconButton'

import { useCommand } from '../../state/commands.hooks'

/**
 * Кнопки капсулы Computer Use на телефоне (ADR 0259): пауза или продолжение и стоп. Стоят в полосе
 * экрана и в шапке живого окошка. В звонке с экраном стопа нет: трубку кладёт человек.
 */
export const ComputerButtons = ({
  agentId,
  computer,
}: {
  agentId: string
  computer: ComputerWire
}) => {
  const { t } = useTranslation()
  const control = useCommand(agentId, 'computer.control')
  const paused = computer.state === 'paused'
  // Нажатие несёт то, что видел телефон: на устаревшем экране это отказ, а не вторая пауза.
  const seen =
    computer.state === 'paused' || computer.state === 'ready' ? computer.state : 'working'
  const press = (action: 'pause' | 'resume' | 'stop') => control.mutate({ action, seen })

  return (
    <>
      <IconButton
        icon={paused ? Play : Pause}
        size="touch"
        label={t(paused ? 'computer.resume' : 'computer.pause')}
        disabled={control.isPending}
        onClick={() => press(paused ? 'resume' : 'pause')}
      />
      {!computer.inCall && (
        <IconButton
          icon={Square}
          size="touch"
          variant="danger"
          label={t('computer.stop')}
          disabled={control.isPending}
          onClick={() => press('stop')}
        />
      )}
    </>
  )
}
