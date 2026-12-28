import { useTranslation } from 'react-i18next'

import type { CheckedFile } from '@agentic-workstation/feed-rules/checked-file'
import { Badge } from '@agentic-workstation/ui/Badge'
import { Card } from '@agentic-workstation/ui/Card'

import { CHECKED_FILE_TONES } from '../Feed.constants'
import styles from '../Feed.module.scss'

/**
 * Файл, который ИИ собрался приложить людям (ADR 0302), - словами: что это, кому и что нашёл
 * проверяющий. Первая страница и «разрешить» - за столом: здесь видно, тот ли файл назван, прежде чем
 * сказать «отправь».
 */
export const CheckedFileItem = ({ file }: { file: CheckedFile }) => {
  const { t } = useTranslation()
  const { name, recipient, what, verdict, status } = file

  return (
    <Card
      size="sm"
      title={t('feed.checkedFile.title')}
      actions={
        <Badge variant="soft" tone={CHECKED_FILE_TONES[status] ?? 'warning'}>
          {t(`feed.checkedFile.status.${status}`, { defaultValue: status })}
        </Badge>
      }>
      <dl className={styles.fileFacts}>
        <dt>{t('feed.checkedFile.name')}</dt>
        <dd>{name}</dd>
        <dt>{t('feed.checkedFile.recipient')}</dt>
        <dd>{recipient}</dd>
        <dt>{t('feed.checkedFile.what')}</dt>
        <dd>{what}</dd>
        <dt>{t('feed.checkedFile.seen')}</dt>
        <dd>{verdict}</dd>
      </dl>
    </Card>
  )
}
