import { CircleCheck, WandSparkles, TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { Notice } from '@agentic-workstation/ui/Notice'

import { useInboxActions } from '../inbox.actions'
import styles from './TidyNotice.module.scss'
import type { TidyNoticeProps } from './TidyNotice.types'

/**
 * Уборка ленты ИИ (ADR 0290) - плашкой над входящими: идёт (Cancel), кончилась (сколько закрыто и
 * «Undo») или не вышла (слова провайдера и Try again). Не в углу окна: и начало, и итог видны там, где
 * нажали, а ушедшему с вида говорит само за себя меньшее число на колокольчике (ADR 0269).
 */
export const TidyNotice = ({ tidy }: TidyNoticeProps) => {
  const { t } = useTranslation()
  const actions = useInboxActions()
  const close = {
    closeLabel: t('common.close'),
    onClose: () => void actions.tidy('inbox:dropTidy'),
  }

  if (tidy.state === 'working') {
    return (
      <Notice
        tone="info"
        icon={WandSparkles}
        actions={
          <Button variant="tinted" size="sm" onClick={close.onClose}>
            {t('inbox.tidy.cancel')}
          </Button>
        }>
        <span className={styles.working}>{t('inbox.tidy.working')}</span>
      </Notice>
    )
  }

  if (tidy.state === 'failed') {
    return (
      <Notice
        tone="danger"
        role="alert"
        icon={TriangleAlert}
        detail={tidy.detail}
        actions={
          <Button variant="tinted" size="sm" onClick={() => void actions.tidy('inbox:tidy')}>
            {t('inbox.tidy.retry')}
          </Button>
        }
        {...close}>
        {t(`inbox.tidy.failures.${tidy.error}`)}
      </Notice>
    )
  }

  if (tidy.cleared === 0) {
    return (
      <Notice tone="neutral" icon={CircleCheck} {...close}>
        {t('inbox.tidy.nothing')}
      </Notice>
    )
  }

  return (
    <Notice
      tone="success"
      icon={CircleCheck}
      detail={t('inbox.tidy.where', { count: tidy.cleared })}
      actions={
        tidy.canUndo && (
          <Button variant="tinted" size="sm" onClick={() => void actions.tidy('inbox:undoTidy')}>
            {t('inbox.tidy.undo')}
          </Button>
        )
      }
      {...close}>
      {t('inbox.tidy.cleared', { count: tidy.cleared })}
    </Notice>
  )
}
