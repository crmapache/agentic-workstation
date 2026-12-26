import { CircleCheck, WandSparkles, TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { InboxTidyWire } from '@agentic-workstation/remote-protocol/inbox-wire-types'
import { Button } from '@agentic-workstation/ui/Button'
import { Notice } from '@agentic-workstation/ui/Notice'

import styles from '../NoticesScreen.module.scss'

type TidyNoticeProps = {
  tidy: NonNullable<InboxTidyWire['now']>
  busy: boolean
  onStart: () => void
  onDrop: () => void
  onUndo: () => void
}

/**
 * Уборка ленты ИИ (ADR 0290) - плашкой над лентой, как у окна: идёт (Cancel), кончилась (сколько
 * закрыто и «Undo») или не вышла (Try again). Идёт она в IDE: телефон можно убрать в карман.
 */
export const TidyNotice = ({ tidy, busy, onStart, onDrop, onUndo }: TidyNoticeProps) => {
  const { t } = useTranslation()
  const close = { closeLabel: t('common.close'), onClose: onDrop }
  const button = (label: string, onClick: () => void) => (
    <Button variant="tinted" size="sm" disabled={busy} onClick={onClick}>
      {label}
    </Button>
  )

  switch (tidy.state) {
    case 'working':
      return (
        <Notice tone="info" icon={WandSparkles} actions={button(t('notices.tidy.cancel'), onDrop)}>
          <span className={styles.tidying}>{t('notices.tidy.working')}</span>
        </Notice>
      )
    case 'failed':
      return (
        <Notice
          tone="danger"
          role="alert"
          icon={TriangleAlert}
          detail={tidy.detail}
          actions={button(t('notices.tidy.retry'), onStart)}
          {...close}>
          {t(`notices.tidy.failures.${tidy.error}`, {
            defaultValue: t('notices.tidy.failures.failed'),
          })}
        </Notice>
      )
    case 'done':
      return tidy.cleared === 0 ? (
        <Notice tone="neutral" icon={CircleCheck} {...close}>
          {t('notices.tidy.nothing')}
        </Notice>
      ) : (
        <Notice
          tone="success"
          icon={CircleCheck}
          actions={tidy.canUndo && button(t('notices.tidy.undo'), onUndo)}
          {...close}>
          {t('notices.tidy.cleared', { count: tidy.cleared })}
        </Notice>
      )
  }
}
