import type { ReactElement } from 'react'
import { useTranslation } from 'react-i18next'

import type { VoiceNoticeCode } from '@shared/conversation-feed'

import { NoteLine } from '@agentic-workstation/ui/NoteLine'

import { VOICE_END_KEYS } from '../NoticeRow.constants'
import styles from '../NoticeRow.module.scss'
import type { NoticeOf } from '../NoticeRow.types'

/**
 * Отметки голосового звонка (ADR 0104), подписью Voice: звонок начался (из панели или с
 * телефона), кончился (и почему, если не положили сами), ответ перебит - и что человек успел
 * услышать: в ленте ответ целиком, а услышал он только начало. Реплика не на языке звонка или
 * неразборчивая (ADR 0138) - тоже здесь: агенту она не ушла, а человек видит, что её отложили.
 */
export const VoiceNoticeRow = ({ item }: { item: NoticeOf<VoiceNoticeCode> }): ReactElement => {
  const { t } = useTranslation()
  const label = t('agentPanel.notice.voice.label')

  if (item.code === 'voice-aside') {
    return (
      <NoteLine label={label}>
        <span className={styles.muted}>
          {t('agentPanel.notice.voice.aside', { heard: item.detail })}
        </span>
      </NoteLine>
    )
  }

  if (item.code === 'voice-heard') {
    return (
      <NoteLine label={label}>
        <span className={styles.muted}>
          {t('agentPanel.notice.voice.heard', { heard: item.detail })}
        </span>
      </NoteLine>
    )
  }

  if (item.code === 'voice-started') {
    return (
      <NoteLine label={label}>
        {item.detail === 'phone'
          ? t('agentPanel.notice.voice.started.phone')
          : t('agentPanel.notice.voice.started.desktop')}
      </NoteLine>
    )
  }

  switch (item.code) {
    case 'voice-ended': {
      const why = VOICE_END_KEYS[item.detail]

      return (
        <NoteLine label={label}>
          {t('agentPanel.notice.voice.ended')}
          {why && <span className={styles.reason}>{t(why)}</span>}
        </NoteLine>
      )
    }
  }
}
