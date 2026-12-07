import { Send, Pencil, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'

import styles from '../CardModal.module.scss'
import type { CardFooterProps } from '../CardModal.types'

/**
 * Низ окна карточки: удаление слева, справа - отправка в очередь (если есть сценарий) и главное
 * действие режима. На чтение это Edit (на нём фокус при открытии: Enter сразу в правку), в
 * правке - Cancel и Save, у новой - Add.
 */
export const CardFooter = ({
  editing,
  isNew,
  canSave,
  send,
  onDelete,
  onSend,
  onEdit,
  onCancel,
  onSave,
}: CardFooterProps) => {
  const { t } = useTranslation()

  return (
    <div className={styles.footer}>
      {!isNew && (
        <Button variant="danger" icon={Trash2} onClick={onDelete}>
          {t('tracker.cardModal.delete')}
        </Button>
      )}
      <span className={styles.spacer} />
      {send && (
        <Button variant="secondary" icon={Send} disabled={send.disabled} onClick={onSend}>
          {t('tracker.cardModal.send')}
        </Button>
      )}
      {editing ? (
        <>
          <Button variant="ghost" onClick={onCancel}>
            {t('tracker.cardModal.cancel')}
          </Button>
          <Button variant="primary" disabled={!canSave} onClick={onSave}>
            {isNew ? t('tracker.cardModal.create') : t('tracker.cardModal.save')}
          </Button>
        </>
      ) : (
        <Button variant="primary" icon={Pencil} data-autofocus onClick={onEdit}>
          {t('tracker.cardModal.editAction')}
        </Button>
      )}
    </div>
  )
}
