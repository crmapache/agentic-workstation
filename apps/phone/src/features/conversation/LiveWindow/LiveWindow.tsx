import { useState, useEffect } from 'react'
import { Globe, MonitorCog } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@agentic-workstation/ui/Badge'
import { Card } from '@agentic-workstation/ui/Card'
import { LiveScreen } from '@agentic-workstation/ui/LiveScreen'

import { liveCaption } from '../../../lib/live-caption.utils'
import { useDesk } from '../../../state/desk.queries'
import { useLiveWindowStore } from '../../../state/live-window.store'
import { useLiveView } from '../../../state/live.hooks'
import { ComputerButtons } from '../../../shell/ComputerButtons/ComputerButtons'
import { LiveStage } from '../../../shell/LiveStage/LiveStage'
import styles from './LiveWindow.module.scss'
import type { LiveWindowProps } from './LiveWindow.types'

/**
 * Живое окошко над лентой (ADR 0310): страница, по которой ИИ ходит в Chrome компьютера, или экран,
 * на котором он работает, - у экрана в шапке пауза и стоп. Нажатие на картинку открывает её на весь
 * экран. Свёрнутое кадров не просит: на мобильной сети это видно.
 */
export const LiveWindow = ({ agentId, conversationId }: LiveWindowProps) => {
  const { t } = useTranslation()
  const isOpen = useLiveWindowStore((state) => state.isOpen)
  const toggle = useLiveWindowStore((state) => state.toggle)
  const setScreenOf = useLiveWindowStore((state) => state.setScreenOf)
  const [isFull, setIsFull] = useState(false)
  const { view, feed } = useLiveView(agentId, conversationId, isOpen)
  const computer = useDesk(agentId)?.computer ?? null
  const hasScreen = view?.source === 'computer'

  // Экран в окошке - полоса «ИИ за экраном» под шапкой повторила бы его.
  useEffect(() => {
    if (!hasScreen) return

    setScreenOf(conversationId)

    return () => setScreenOf(null)
  }, [hasScreen, conversationId, setScreenOf])

  if (!view) return null

  const isBrowser = view.source === 'browser'
  const caption = liveCaption(t, view)
  const label = t('live.picture', { what: caption })
  const isStill = view.state !== 'live'

  const handleFull = () => setIsFull(true)
  const handleSmall = () => setIsFull(false)

  return (
    <div className={styles.window}>
      <Card
        size="sm"
        icon={isBrowser ? Globe : MonitorCog}
        title={t(isBrowser ? 'live.browser' : 'live.screen')}
        hint={
          <>
            <span className={styles.caption}>{caption}</span>
            {view.state === 'paused' && (
              <Badge variant="status" tone="warning">
                {t('computer.paused')}
              </Badge>
            )}
          </>
        }
        actions={
          hasScreen &&
          computer?.conversationId === conversationId && (
            <ComputerButtons agentId={agentId} computer={computer} />
          )
        }
        collapse={{
          expanded: isOpen,
          label: t(isOpen ? 'live.collapse' : 'live.open'),
          onToggle: toggle,
        }}>
        <button
          type="button"
          className={styles.picture}
          aria-label={t('live.expand')}
          onClick={handleFull}>
          <LiveScreen feed={feed} label={label} dimmed={isStill} />
        </button>
      </Card>
      <LiveStage
        feed={feed}
        label={label}
        dimmed={isStill}
        open={isFull && isOpen}
        onClose={handleSmall}
      />
    </div>
  )
}
