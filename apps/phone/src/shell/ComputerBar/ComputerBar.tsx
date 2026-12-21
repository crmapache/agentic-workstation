import { MonitorCog } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { Notice } from '@agentic-workstation/ui/Notice'

import { useCommand } from '../../state/commands.hooks'
import { useDesk } from '../../state/desk.queries'
import styles from './ComputerBar.module.scss'
import { computerWho } from './ComputerBar.utils'

/**
 * ИИ занимает экран компьютера (Computer Use, ADR 0259): чья работа, что делает и кнопки капсулы -
 * пауза и стоп - на каждом экране этой IDE, как капсула внизу экрана Mac. Экран свободен - полосы
 * нет. В звонке с экраном стопа нет: трубку кладёт человек.
 */
export const ComputerBar = ({ agentId }: { agentId: string }) => {
  const { t } = useTranslation()
  const computer = useDesk(agentId)?.computer ?? null
  const control = useCommand(agentId, 'computer.control')

  if (!computer) return null

  const paused = computer.state === 'paused'
  const seen =
    computer.state === 'paused' || computer.state === 'ready' ? computer.state : 'working'
  const press = (action: 'pause' | 'resume' | 'stop') => control.mutate({ action, seen })

  return (
    <div className={styles.bar}>
      <Notice
        tone={paused ? 'warning' : 'accent'}
        icon={MonitorCog}
        label={paused ? t('computer.paused') : undefined}
        detail={computer.said || undefined}
        actions={
          <>
            <Button
              size="touch"
              variant="tinted"
              disabled={control.isPending}
              onClick={() => press(paused ? 'resume' : 'pause')}>
              {t(paused ? 'computer.resume' : 'computer.pause')}
            </Button>
            {!computer.inCall && (
              <Button
                size="touch"
                variant="tinted"
                disabled={control.isPending}
                onClick={() => press('stop')}>
                {t('computer.stop')}
              </Button>
            )}
          </>
        }>
        {computerWho(t, computer)}
      </Notice>
    </div>
  )
}
