import { Pencil, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'

import styles from '../EntryModal.module.scss'
import type { EntryFooterProps } from '../EntryModal.types'
import { FooterNotice } from './FooterNotice'

/**
 * Низ окна записи: удаление слева, посередине - строка о копии или отказе, справа - главное
 * действие режима. На чтение это Edit (фокус на нём: Enter сразу в правку), в правке - Cancel и
 * Save, у новой - Create.
 */
export const EntryFooter = ({
  isEditing,
  isNew,
  canSave,
  notice,
  onDelete,
  onEdit,
  onCancel,
  onSave,
}: EntryFooterProps) => {
  const { t } = useTranslation()

  return (
    <div className={styles.footer}>
      {!isNew && !isEditing && (
        <Button variant="danger" icon={Trash2} onClick={onDelete}>
          {t('vault.entry.delete')}
        </Button>
      )}
      <div className={styles.message}>{notice && <FooterNotice notice={notice} />}</div>
      {isEditing ? (
        <>
          <Button variant="ghost" onClick={onCancel}>
            {t('vault.form.cancel')}
          </Button>
          <Button variant="primary" disabled={!canSave} onClick={onSave}>
            {isNew ? t('vault.form.create') : t('vault.form.save')}
          </Button>
        </>
      ) : (
        <Button variant="primary" icon={Pencil} data-autofocus onClick={onEdit}>
          {t('vault.entry.edit')}
        </Button>
      )}
    </div>
  )
}
