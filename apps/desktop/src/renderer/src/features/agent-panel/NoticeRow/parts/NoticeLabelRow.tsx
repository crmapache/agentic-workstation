import type { ReactElement } from 'react'
import { useTranslation } from 'react-i18next'

import { NoteLine } from '@agentic-workstation/ui/NoteLine'

import { FAST_REASON_KEYS, BACKGROUND_OUTCOMES } from '../NoticeRow.constants'
import styles from '../NoticeRow.module.scss'
import type { NoticeOf, LabelNoticeCode } from '../NoticeRow.types'
import { clockLabel } from '../../../../lib/dates.utils'
import { useClockFormat } from '../../../../state/ide-prefs.queries'
import { HarnessNoticeRow } from './HarnessNoticeRow'

/**
 * Отметки с подписью, как в ACC: Session - процесс упал (с кодом выхода и причиной из
 * stderr), Fast - быстрый режим не включился и почему, Settings - репозиторий перебивает
 * выбранный аккаунт: чьи имена, без значений. Connectors - процесс поднялся без
 * коннекторов IDE. Background - фоновая команда, наблюдатель или будильник агента погибли с
 * процессом: их чип пропал, а агент, который ждал отчёта, события или пробуждения, иначе ждал
 * бы молча; у Kimi он же - отчёт фоновой задачи, которым агент сам начал ход.
 */
export const NoticeLabelRow = ({ item }: { item: NoticeOf<LabelNoticeCode> }): ReactElement => {
  const { t } = useTranslation()
  const clockFormat = useClockFormat()

  if (item.code === 'fast') {
    const reason = FAST_REASON_KEYS[item.detail]

    return (
      <NoteLine label={t('agentPanel.notice.fast.label')} tone="warning">
        {t('agentPanel.notice.fast.title')}{' '}
        <span className={styles.muted}>
          {reason ? t(reason) : t('agentPanel.notice.fast.reasons.unknown')}
        </span>
        <span className={styles.reason}>{t('agentPanel.notice.fast.hint')}</span>
      </NoteLine>
    )
  }

  if (
    item.code === 'harness-changed' ||
    item.code === 'instructions-cut' ||
    item.code === 'hooks-waiting'
  ) {
    return <HarnessNoticeRow item={{ ...item, code: item.code }} />
  }

  if (item.code === 'connectors-missing') {
    return (
      <NoteLine label={t('agentPanel.notice.connectorsMissing.label')} tone="warning">
        {t('agentPanel.notice.connectorsMissing.text')}
      </NoteLine>
    )
  }

  if (item.code === 'command-lost' || item.code === 'monitor-lost' || item.code === 'wakeup-lost') {
    const why = item.subject === 'restarted' ? 'restarted' : 'exited'
    const lost = item.code === 'monitor-lost' ? 'monitorLost' : 'commandLost'

    return (
      <NoteLine label={t('agentPanel.notice.commandLost.label')} tone="warning">
        {item.code === 'wakeup-lost' ? (
          t(`agentPanel.notice.wakeupLost.${why}`, {
            clock: clockLabel(Number(item.detail), clockFormat),
          })
        ) : (
          <>
            {t(`agentPanel.notice.${lost}.${why}`)}{' '}
            <span className={styles.modelTo}>{item.detail}</span>
          </>
        )}
      </NoteLine>
    )
  }

  if (item.code === 'background-report') {
    const outcome = BACKGROUND_OUTCOMES.find((one) => one === item.subject) ?? 'other'

    return (
      <NoteLine
        label={t('agentPanel.notice.commandLost.label')}
        tone={outcome === 'completed' ? 'neutral' : 'warning'}>
        {t(`agentPanel.notice.backgroundReport.${outcome}`)}{' '}
        <span className={styles.modelTo}>{item.detail}</span>
      </NoteLine>
    )
  }

  switch (item.code) {
    case 'outranked':
      return (
        <NoteLine label={t('agentPanel.notice.outranked.label')} tone="warning">
          {t('agentPanel.notice.outranked.text')}{' '}
          <span className={styles.modelTo}>{item.detail}</span>
        </NoteLine>
      )
    case 'process-exited': {
      const code = /^\d+$/.test(item.detail) ? item.detail : ''

      return (
        <NoteLine label={t('agentPanel.notice.crash.label')} tone="danger">
          {code
            ? t('agentPanel.notice.crash.withCode', { code })
            : t('agentPanel.notice.crash.text')}
          {item.detail && !code && <span className={styles.reason}>{item.detail}</span>}
        </NoteLine>
      )
    }
  }
}
