import clsx from 'clsx'
import { useTranslation } from 'react-i18next'

import type { FleetDot } from '@agentic-workstation/feed-rules/agent-run'
import { fleetDot, isDroppedAgent } from '@agentic-workstation/feed-rules/agent-run'
import { Badge } from '@agentic-workstation/ui/Badge'
import type { BadgeTone } from '@agentic-workstation/ui/Badge.types'

import styles from '../AgentRun.module.scss'
import type { FleetAgentRowProps } from '../AgentRun.types'
import { factsText } from '../AgentRun.utils'

/** Точка агента - тоном метки, как точка состояния в окне: работа, готов, упал, тихий. */
const DOT_TONE: Record<FleetDot, BadgeTone> = {
  running: 'warning',
  done: 'success',
  crashed: 'danger',
  idle: 'neutral',
}

/**
 * Агент флота строкой: точка состояния и подпись, под ними факты - экран телефона узкий, и
 * факты справа съели бы подпись. Вся строка - кнопка: окно агента открывается поверх. Открывать
 * нечего (ждёт в очереди) или негде (журнал шага) - строка не нажимается.
 */
export const FleetAgentRow = ({ agent, live, now, onOpen }: FleetAgentRowProps) => {
  const { t } = useTranslation()
  const dropped = isDroppedAgent(agent.state, live)
  const canOpen = Boolean(onOpen) && Boolean(agent.prompt || agent.result || agent.agentId)
  const facts = factsText(t, agent, now, { dropped, withError: true })
  const isQuiet = dropped || agent.state === 'queued' || agent.state === 'skipped'

  return (
    <button
      type="button"
      className={clsx(styles.agent, isQuiet && styles.quiet)}
      disabled={!canOpen}
      onClick={() => onOpen?.(agent.index)}>
      <span className={styles.agentLabel}>
        <Badge variant="marker" size="sm" tone={DOT_TONE[fleetDot(agent.state, dropped)]}>
          {agent.label}
        </Badge>
      </span>
      {facts && <span className={styles.facts}>{facts}</span>}
    </button>
  )
}
