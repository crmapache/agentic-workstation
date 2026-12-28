import { useTranslation } from 'react-i18next'

import { formatBytes } from '@agentic-workstation/feed-rules/file-size'
import { Badge } from '@agentic-workstation/ui/Badge'
import { Button } from '@agentic-workstation/ui/Button'
import { Card } from '@agentic-workstation/ui/Card'
import { FileIcon } from '@agentic-workstation/ui/FileIcon'

import {
  openAttachment,
  useAttachmentCard,
  useAllowAttachment,
} from '../../../state/attachments.queries'
import { STATUS_KEYS, STATUS_TONES } from './CheckedFileCard.constants'
import styles from './CheckedFileCard.module.scss'
import type { CheckedFileCardProps } from './CheckedFileCard.types'

/**
 * Файл, который ИИ собрался приложить людям (ADR 0302): первая страница, что это и кому, и что сказал
 * проверяющий. По ней человек решает, отправлять ли: уйдёт ровно эта копия. Не пропущенный файл человек
 * может разрешить сам. Копию уже убрали - карточки нет, о проверке говорит строка вызова.
 */
export const CheckedFileCard = ({ id }: CheckedFileCardProps) => {
  const { t } = useTranslation()
  const card = useAttachmentCard(id)
  const allow = useAllowAttachment(id)

  if (!card) return null

  const status = card.isAllowedByPerson ? 'allowed' : card.status

  const handleOpen = () => void openAttachment(id)
  const handleAllow = () => void allow()

  return (
    <Card
      size="sm"
      title={t('agentPanel.checkedFile.title')}
      actions={
        <Badge variant="soft" tone={STATUS_TONES[status]}>
          {t(STATUS_KEYS[status])}
        </Badge>
      }
      footer={
        <>
          <Button size="sm" onClick={handleOpen}>
            {t('agentPanel.checkedFile.open')}
          </Button>
          {card.status !== 'ready' && (
            <Button size="sm" onClick={handleAllow}>
              {t('agentPanel.checkedFile.allow')}
            </Button>
          )}
          <span className={styles.size}>{formatBytes(card.bytes)}</span>
        </>
      }>
      <div className={styles.content}>
        <button
          type="button"
          className={styles.preview}
          aria-label={t('agentPanel.checkedFile.openNamed', { name: card.name })}
          onClick={handleOpen}>
          {card.preview ? (
            <img className={styles.picture} src={card.preview} alt="" />
          ) : (
            <FileIcon path={card.name} kind="file" />
          )}
        </button>
        <dl className={styles.facts}>
          <dt>{t('agentPanel.checkedFile.name')}</dt>
          <dd>{card.name}</dd>
          <dt>{t('agentPanel.checkedFile.recipient')}</dt>
          <dd>{card.recipient}</dd>
          <dt>{t('agentPanel.checkedFile.what')}</dt>
          <dd>{card.what}</dd>
          <dt>
            {t(
              card.status === 'unchecked'
                ? 'agentPanel.checkedFile.why'
                : 'agentPanel.checkedFile.seen',
            )}
          </dt>
          <dd>{card.verdict}</dd>
        </dl>
      </div>
    </Card>
  )
}
