import { memo, useState } from 'react'
import clsx from 'clsx'
import { useTranslation } from 'react-i18next'

import { Badge } from '@agentic-workstation/ui/Badge'
import { letterCase } from '@agentic-workstation/ui/Badge.utils'
import { Disclosure } from '@agentic-workstation/ui/Disclosure'

import { useToolWait } from '../computer-wait.hooks'
import { useFeedScope, useAwaitingTool } from '../feed-scope.context'
import { chipTone, toolChip } from '../tool-icons'
import { toolTarget } from '../tool-summary.utils'
import { ElapsedTime } from '../ElapsedTime/ElapsedTime'
import { CHIP_KEYS } from '../ToolHead/ToolHead.constants'
import { ToolRow } from '../ToolRow/ToolRow'
import { ToolStatus } from '../ToolStatus/ToolStatus'
import { useGroupCollapsed } from './ToolGroup.hooks'
import styles from './ToolGroup.module.scss'
import type { ToolGroupProps } from './ToolGroup.types'

/**
 * Подряд идущие вызовы одной строкой, как в ACC: пока пачка идёт - в шапке текущий
 * вызов и «· running», справа «N tools» и время; кончилась - «N tools». Раскрытая -
 * карточки вызовов. Из одного вызова - просто его карточка, без рамки группы. Текущий вызов
 * модель ещё пишет - в шапке он такой же, как своя строка (ADR 0226).
 */
export const ToolGroup = memo(({ items }: ToolGroupProps) => {
  const { t } = useTranslation()
  const { projectPath } = useFeedScope()
  const awaitingId = useAwaitingTool()
  const [isOpen, setIsOpen] = useState(false)
  const isRunning = items.some((tool) => tool.status === 'running')
  const isCollapsed = useGroupCollapsed(isRunning)
  const current = items.at(-1)
  const wait = useToolWait(current)
  const startedAt = Math.min(...items.map((tool) => tool.startedAt || Number.MAX_SAFE_INTEGER))
  const endedAt = isRunning ? 0 : Math.max(...items.map((tool) => tool.endedAt))
  const count = t('agentPanel.feed.tool.count', { count: items.length })
  const target = current ? toolTarget(current, projectPath) : ''
  const isWriting = Boolean(current?.drafting)
  const writingNote = isWriting && !target ? t('agentPanel.feed.tool.writingCall') : ''

  const handleToggle = () => setIsOpen((value) => !value)

  if (items.length === 1 && current) return <ToolRow tool={current} />
  if (!current) return null

  const chip = toolChip(current.action)

  return (
    <div className={styles.toolGroup}>
      <Disclosure
        expanded={isOpen}
        data-case={letterCase(isCollapsed ? count : target || writingNote)}
        onClick={handleToggle}>
        {isCollapsed ? (
          <span className={styles.target}>{count}</span>
        ) : (
          <>
            <Badge tone={chipTone(chip)} variant="soft" live={isWriting}>
              {t(CHIP_KEYS[chip])}
            </Badge>
            <span className={clsx(styles.target, writingNote && styles.writingNote)}>
              {writingNote || target}
            </span>
            {isRunning && (
              <ToolStatus
                meta={{ kind: 'none' }}
                running={!isWriting}
                awaiting={current.id === awaitingId}
                wait={wait}
                writing={current.drafting?.lines}
              />
            )}
          </>
        )}
        <span className={styles.spacer} />
        {!isCollapsed && <span className={styles.count}>{count}</span>}
        <ElapsedTime
          startedAt={startedAt === Number.MAX_SAFE_INTEGER ? 0 : startedAt}
          endedAt={endedAt}
        />
      </Disclosure>
      {isOpen && (
        <div className={styles.body}>
          {items.map((tool) => (
            <ToolRow key={tool.id} tool={tool} />
          ))}
        </div>
      )}
    </div>
  )
})

ToolGroup.displayName = 'ToolGroup'
