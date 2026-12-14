import { useState } from 'react'
import clsx from 'clsx'
import { useTranslation } from 'react-i18next'

import { Section } from '@agentic-workstation/ui/Section'

import { text } from '../Feed/Feed.utils'
import { Markdown } from '../../../shell/Markdown/Markdown'
import { useIdeNow } from './AgentRun.hooks'
import styles from './AgentRun.module.scss'
import type { AgentRunProps } from './AgentRun.types'
import { fleetOf, errandOf, reportOf, endNoteOf, fleetAgentAt } from './AgentRun.utils'
import { FleetAgentSheet } from './parts/FleetAgentSheet'
import { FleetList } from './parts/FleetList'

/**
 * Раскрытый вызов субагента или флота workflow - как карточка агента в панели IDE: задание
 * словами модели (а не вход вызова JSON-ом), флот - фазами и агентами, чем кончился, если не
 * ответом, и его отчёт. Агент флота открывается окном поверх с тем, что он сказал.
 */
export const AgentRun = ({ item, reader }: AgentRunProps) => {
  const { t } = useTranslation()
  const [openIndex, setOpenIndex] = useState<number | null>(null)
  const live = text(item, 'status') === 'running'
  const fleet = fleetOf(item)
  // Время идущих агентов тикает раз в секунду, у кончившегося прогона тикать нечему.
  const now = useIdeNow(reader?.agentId, live && (fleet?.running ?? 0) > 0 ? 1000 : 60_000)
  const errand = errandOf(item)
  const note = endNoteOf(t, item)
  const report = reportOf(item)
  const opened = reader && openIndex !== null ? fleetAgentAt(fleet, openIndex) : null

  return (
    <div className={styles.agentRun}>
      {errand && (
        <Section size="sm" title={t('agentRun.errand')}>
          <p className={styles.text}>{errand}</p>
        </Section>
      )}
      {fleet && (
        <FleetList fleet={fleet} live={live} now={now} onOpen={reader ? setOpenIndex : undefined} />
      )}
      {note && <p className={clsx(styles.note, note.tone === 'bad' && styles.bad)}>{note.text}</p>}
      {report && (
        <div className={styles.report}>
          <Markdown text={report} />
        </div>
      )}
      {opened && reader && (
        <FleetAgentSheet
          agent={opened}
          live={live}
          now={now}
          reader={reader}
          onClose={() => setOpenIndex(null)}
        />
      )}
    </div>
  )
}
