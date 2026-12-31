import { useState } from 'react'
import { Globe, Maximize2, MonitorCog } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@agentic-workstation/ui/Badge'
import { Card } from '@agentic-workstation/ui/Card'
import { IconButton } from '@agentic-workstation/ui/IconButton'
import { LiveScreen } from '@agentic-workstation/ui/LiveScreen'
import { Modal } from '@agentic-workstation/ui/Modal'

import { liveCaption } from '../live-caption.utils'
import { useLivePanelStore } from '../live-panel.store'
import { useLiveView } from './LivePanel.hooks'
import styles from './LivePanel.module.scss'
import type { LivePanelProps } from './LivePanel.types'

/**
 * Живое окошко над лентой (ADR 0310): страница, по которой ИИ ходит в Chrome, или экран, на котором
 * он работает. Встаёт, когда он за них взялся, и уходит с концом хода - на его месте в ленте
 * остаётся запись. Сворачивается до шапки и раскрывается почти во всю IDE (ADR 0316); свёрнутое кадров
 * не просит.
 */
export const LivePanel = ({ conversationId }: LivePanelProps) => {
  const { t } = useTranslation()
  const isOpen = useLivePanelStore((state) => state.isOpen)
  const toggle = useLivePanelStore((state) => state.toggle)
  const [isWide, setIsWide] = useState(false)
  const { view, feed } = useLiveView(conversationId, isWide ? 'wide' : isOpen ? 'small' : 'none')

  if (!view) return null

  const isBrowser = view.source === 'browser'
  const title = t(isBrowser ? 'agentPanel.live.browser' : 'agentPanel.live.screen')
  const caption = liveCaption(t, view)
  const screen = {
    feed,
    label: t('agentPanel.live.picture', { what: caption }),
    dimmed: view.state !== 'live',
  }

  const handleExpand = () => setIsWide(true)
  const handleShrink = () => setIsWide(false)

  return (
    <div className={styles.livePanel}>
      <Card
        size="sm"
        icon={isBrowser ? Globe : MonitorCog}
        title={title}
        hint={
          <>
            <span className={styles.caption}>{caption}</span>
            {view.state === 'paused' && (
              <Badge variant="status" tone="warning">
                {t('agentPanel.live.paused')}
              </Badge>
            )}
          </>
        }
        actions={
          <IconButton
            icon={Maximize2}
            size="sm"
            label={t('agentPanel.live.expand')}
            onClick={handleExpand}
          />
        }
        collapse={{
          expanded: isOpen,
          label: t(isOpen ? 'agentPanel.live.collapse' : 'agentPanel.live.open'),
          onToggle: toggle,
        }}>
        <LiveScreen {...screen} />
      </Card>
      <Modal
        open={isWide}
        size="full"
        icon={isBrowser ? Globe : MonitorCog}
        title={title}
        description={caption}
        closeLabel={t('common.close')}
        onClose={handleShrink}>
        {isWide && <LiveScreen {...screen} size="fill" />}
      </Modal>
    </div>
  )
}
