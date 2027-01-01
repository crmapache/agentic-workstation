import type { ReactElement } from 'react'
import { memo } from 'react'
import { useTranslation } from 'react-i18next'

import { NoteLine } from '@agentic-workstation/ui/NoteLine'

import { ModelNoteRow } from '../ModelNoteRow/ModelNoteRow'
import { ModLogRow } from '../ModLogRow/ModLogRow'
import { ACCOUNT_STOP } from './NoticeRow.constants'
import styles from './NoticeRow.module.scss'
import type { NoticeRowProps } from './NoticeRow.types'
import { CheckpointRow } from './parts/CheckpointRow'
import { CompactRow } from './parts/CompactRow'
import { ErrorRow } from './parts/ErrorRow'
import { ForkSeam } from './parts/ForkSeam'
import { LimitRow } from './parts/LimitRow'
import { NoticeLabelRow } from './parts/NoticeLabelRow'
import { RetryRow } from './parts/RetryRow'
import { SessionRow } from './parts/SessionRow'
import { VoiceNoticeRow } from './parts/VoiceNoticeRow'

/**
 * Служебные строки ленты, как в ACC: отметки (cleared, rewound, шов форка), строки с подписью
 * (NoteLine: Context, Retry, Model, Limit, Session, Fast, Settings) и ошибки красной плашкой с
 * крестиком (сюда же - форк, который пришлось нести целиком).
 */
export const NoticeRow = memo(({ item }: NoticeRowProps): ReactElement => {
  const { t } = useTranslation()

  switch (item.kind) {
    case 'compact':
      return <CompactRow item={item} />
    case 'retry':
      return <RetryRow item={item} />
    case 'limit':
      return <LimitRow item={item} />
    case 'model':
      return (
        <NoteLine label={t('agentPanel.notice.model.label')} tone="warning">
          <span className={styles.modelFrom}>{item.from}</span>
          {' → '}
          <span className={styles.modelTo}>{item.to}</span>{' '}
          <span className={styles.muted}>{t('agentPanel.notice.model.note')}</span>
          {item.reason && <span className={styles.reason}>{item.reason}</span>}
        </NoteLine>
      )
    default:
      break
  }

  switch (item.code) {
    case 'cleared':
      return (
        <CheckpointRow chip={t('agentPanel.notice.chips.clear')}>
          {t('agentPanel.notice.cleared')}
        </CheckpointRow>
      )
    case 'rewound':
      return (
        <CheckpointRow chip={t('agentPanel.notice.chips.rewind')}>
          {t('agentPanel.notice.rewound')}
        </CheckpointRow>
      )
    case 'forked':
      return <ForkSeam item={item} />
    case 'session':
      return <SessionRow item={item} />
    case 'interrupted':
      // Процесс сняла панель ради переезда на другой аккаунт - так и сказано (как в ACC).
      return (
        <div className={styles.quiet}>
          {item.detail === ACCOUNT_STOP
            ? t('agentPanel.notice.interruptedForAccount')
            : t('agentPanel.notice.interrupted')}
        </div>
      )
    case 'process-exited':
    case 'fast':
    case 'outranked':
    case 'connectors-missing':
    case 'harness-changed':
    case 'instructions-cut':
    case 'hooks-waiting':
    case 'command-lost':
    case 'monitor-lost':
    case 'wakeup-lost':
    case 'background-report':
      return <NoticeLabelRow item={{ ...item, code: item.code }} />
    case 'voice-started':
    case 'voice-ended':
    case 'voice-heard':
    case 'voice-aside':
      return <VoiceNoticeRow item={{ ...item, code: item.code }} />
    // Лог мода CLI и судьба выбора модели (panel/): свои строки рядом.
    case 'mod':
      return <ModLogRow item={item} />
    case 'model-stuck':
    case 'model-swap':
      return <ModelNoteRow item={{ ...item, code: item.code }} />
    // Сбои - красной плашкой; заголовок знакомым (ERROR_TITLE_KEYS), прочим - текст CLI.
    case 'start-failed':
    case 'cli-error':
    case 'not-logged-in':
    case 'rate-limited':
    case 'quota-exhausted':
    case 'terms-blocked':
    case 'fork-whole':
      return <ErrorRow item={item} />
  }
})

NoticeRow.displayName = 'NoticeRow'
