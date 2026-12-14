import clsx from 'clsx'

import { Button } from '../Button/Button'
import { Dialog } from '../Dialog/Dialog'
import styles from './ConfirmDialog.module.scss'
import type { ConfirmDialogProps } from './ConfirmDialog.types'
import { isShown } from './ConfirmDialog.utils'

/**
 * Вопрос «точно?» перед действием поверх Dialog - один вид на всё окно: отмена тихая и первой,
 * подтверждение красное у необратимого и главное у обратимого, что уходит и что из этого
 * выйдет - одной ступенью кегля. Тексты приходят пропсами; закрывает диалог вызывающий.
 */
export const ConfirmDialog = ({
  open,
  title,
  subject,
  subjectCode = false,
  note,
  children,
  error,
  cancelLabel,
  confirmLabel,
  tone = 'danger',
  confirmDisabled = false,
  focusConfirm = false,
  onConfirm,
  onClose,
}: ConfirmDialogProps) => {
  const handleSubmit = () => {
    if (!confirmDisabled) onConfirm()
  }

  return (
    <Dialog
      open={open}
      title={title}
      onSubmit={handleSubmit}
      onClose={onClose}
      actions={
        <>
          <Button type="button" variant="ghost" onClick={onClose}>
            {cancelLabel}
          </Button>
          <Button
            type="submit"
            variant={tone}
            disabled={confirmDisabled}
            data-autofocus={focusConfirm || undefined}>
            {confirmLabel}
          </Button>
        </>
      }>
      <div className={styles.body}>
        {isShown(subject) && (
          <div className={clsx(styles.subject, subjectCode && styles.subjectCode)}>{subject}</div>
        )}
        {isShown(note) && <p className={styles.note}>{note}</p>}
        {children}
        {isShown(error) && <p className={styles.error}>{error}</p>}
      </div>
    </Dialog>
  )
}
