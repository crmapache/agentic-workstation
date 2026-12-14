import { RotateCcw, CircleAlert, FileWarning } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { Notice } from '@agentic-workstation/ui/Notice'

import styles from '../ComponentsView.module.scss'
import { Specimen } from '../../Specimen/Specimen'

/**
 * Плашки-сообщения (Notice) во всех тонах в колонке шириной с узкую панель: подпись - первое
 * слово, текст цветом тона, подробность тише; кнопки и крестик - в тоне плашки (tinted).
 */
export const NoticeSpecimen = () => {
  const { t } = useTranslation('showcase')

  return (
    <Specimen wide label={t('specimens.notice')}>
      <div className={styles.noteColumn}>
        <Notice
          tone="danger"
          icon={CircleAlert}
          label={t('samples.noticeFailed')}
          detail={t('samples.noticeFailedDetail')}
          actions={
            <Button variant="tinted" size="sm" icon={RotateCcw}>
              {t('samples.noticeRetry')}
            </Button>
          }
          onClose={() => undefined}
          closeLabel={t('samples.noticeClose')}>
          {t('samples.noticeFailedText')}
        </Notice>
        <Notice tone="warning" label={t('samples.noticeLimit')}>
          {t('samples.noticeLimitText')}
        </Notice>
        <Notice
          tone="warning"
          icon={FileWarning}
          actionsBelow
          actions={
            <>
              <Button variant="tinted" size="sm">
                {t('samples.noticeReload')}
              </Button>
              <Button variant="tinted" size="sm">
                {t('samples.noticeKeep')}
              </Button>
            </>
          }>
          {t('samples.noticeChangedText')}
        </Notice>
        <Notice
          tone="accent"
          label={t('samples.noticeQuestion')}
          actions={
            <Button variant="tinted" size="sm">
              {t('samples.noticeAnswer')}
            </Button>
          }>
          {t('samples.noticeQuestionText')}
        </Notice>
        <Notice tone="info">{t('samples.noticeInfoText')}</Notice>
        <Notice tone="success" label={t('samples.noticeDone')}>
          {t('samples.noticeDoneText')}
        </Notice>
        <Notice tone="neutral">{t('samples.noticeNeutralText')}</Notice>
      </div>
    </Specimen>
  )
}
