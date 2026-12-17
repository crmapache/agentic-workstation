import { useState } from 'react'
import clsx from 'clsx'
import { X, Check, Wrench } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { FeedItemWire } from '@agentic-workstation/remote-protocol/wire-types'
import { letterCase } from '@agentic-workstation/ui/Badge.utils'
import { Disclosure } from '@agentic-workstation/ui/Disclosure'
import { Spinner } from '@agentic-workstation/ui/Spinner'

import { ROW_ICON_SIZE, ROW_ICON_STROKE } from '../Feed.constants'
import styles from '../Feed.module.scss'
import {
  text,
  fields,
  actionOf,
  inputText,
  toolLabel,
  editCounts,
  toolSummary,
} from '../Feed.utils'
import { AgentRun } from '../../AgentRun/AgentRun'
import type { FleetReader } from '../../AgentRun/AgentRun.types'
import { hasAgentRun, isAgentCall } from '../../AgentRun/AgentRun.utils'
import { PathText } from '../../../../shell/PathText/PathText'
import { callWriting } from './ToolItem.utils'

const StatusIcon = ({ status }: { status: string }) => {
  if (status === 'running') return <Spinner size="sm" tone="accent" />
  if (status === 'done') {
    return (
      <Check
        className={styles.done}
        size={ROW_ICON_SIZE}
        strokeWidth={ROW_ICON_STROKE}
        aria-hidden
      />
    )
  }

  return (
    <X className={styles.failed} size={ROW_ICON_SIZE} strokeWidth={ROW_ICON_STROKE} aria-hidden />
  )
}

/**
 * Вызов инструмента одной строкой: что и о чём, правка - итогом +N -M (большая правка без
 * диффа CLI - «±», как в IDE), у субагента - сколько шагов внутри. Строка - по виду действия
 * (у любого провайдера), у IDE постарше - по имени инструмента Claude Code. Нажатие раскрывает
 * вход и вывод, а у субагента и флота workflow - то же, что карточка агента в окне: задание,
 * агентов флота и отчёт (AgentRun). Идущую задачу за вызовом (субагент, фоновая команда) ведёт
 * капсула над лентой, как чип потока в панели IDE.
 */
export const ToolItem = ({
  item,
  steps,
  fleet,
}: {
  item: FeedItemWire
  steps: number
  /** Чей разговор - агента флота можно открыть; нет - журнал шага. */
  fleet: FleetReader | undefined
}) => {
  const { t } = useTranslation()
  const [isOpen, setIsOpen] = useState(false)
  const name = text(item, 'name')
  const input = fields(item, 'input') ?? {}
  const action = actionOf(item)
  const result = fields(item, 'result')
  const status = text(item, 'status')
  const counts = editCounts(name, input, result, action)
  const output = result ? text(result, 'stdout') || text(result, 'text') : ''
  const errors = result ? text(result, 'stderr') : ''
  const agentCall = isAgentCall(item)
  const label = toolLabel(name, action) || t('feed.tool')
  const summary = toolSummary(name, input, action)
  const writing = callWriting(item, summary)

  return (
    <div className={styles.toolItem}>
      <div className={styles.toolRow}>
        <div className={styles.toolRowMain}>
          <Disclosure
            size="touch"
            expanded={isOpen}
            disabled={agentCall && !hasAgentRun(item)}
            data-case={letterCase(label)}
            onClick={() => setIsOpen((open) => !open)}>
            <StatusIcon status={status} />
            <span className={clsx(styles.toolName, writing.writing && styles.writing)}>
              {label}
            </span>
            <span className={clsx(styles.toolSummary, writing.note && styles.writingNote)}>
              {writing.note === 'task' && t('feed.writingTask')}
              {writing.note === 'call' && t('feed.writingCall')}
              {!writing.note && <PathText text={summary} />}
            </span>
            {writing.lines > 0 && (
              <span className={clsx(styles.steps, styles.writing)}>
                {t('feed.writtenLines', { count: writing.lines })}
              </span>
            )}
            {/* Итога правки, пока модель пишет вызов, ещё нет - вместо него строки файла выше. */}
            {counts && !writing.writing && (
              <span className={styles.counts}>
                {counts === 'uncounted' ? (
                  <span className={styles.uncounted}>{t('feed.uncounted')}</span>
                ) : (
                  <>
                    <span className={styles.added}>{t('feed.added', { count: counts.added })}</span>
                    <span className={styles.removed}>
                      {t('feed.removed', { count: counts.removed })}
                    </span>
                  </>
                )}
              </span>
            )}
            {steps > 0 && <span className={styles.steps}>{t('feed.steps', { count: steps })}</span>}
          </Disclosure>
        </div>
      </div>
      {isOpen && agentCall && (
        <div className={styles.toolBody}>
          <AgentRun item={item} reader={fleet} />
        </div>
      )}
      {isOpen && !agentCall && (
        <div className={styles.toolBody}>
          <pre className={styles.output}>
            <PathText text={inputText(name, input, action)} />
          </pre>
          {output && (
            <pre className={styles.output}>
              <PathText text={output} />
            </pre>
          )}
          {errors && (
            <pre className={styles.errorOutput}>
              <PathText text={errors} />
            </pre>
          )}
          {status !== 'running' && status !== 'done' && (
            <p className={styles.toolState}>
              <Wrench size={ROW_ICON_SIZE} strokeWidth={ROW_ICON_STROKE} aria-hidden />
              {t(`feed.toolStatus.${status}`, { defaultValue: status })}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
