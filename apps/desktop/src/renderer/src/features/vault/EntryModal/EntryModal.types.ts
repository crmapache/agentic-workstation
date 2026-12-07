import type { SecretsView, SecretEntryView } from '@shared/secrets'

import type { EntryPlace, VaultNotice } from '../vault.types'

export type EntryModalProps = {
  view: SecretsView
  /** null - новая запись: окно сразу в правке. */
  entry: SecretEntryView | null
  /** У новой - раздел и папка, откуда её начали; null - раздел проекта, без папки. */
  place: EntryPlace | null
}

export type EntryFooterProps = {
  isEditing: boolean
  isNew: boolean
  canSave: boolean
  /** На чтение - скопировано или отказ; в правке - отказ без своего поля. */
  notice: VaultNotice | null
  onDelete: () => void
  onEdit: () => void
  onCancel: () => void
  onSave: () => void
}

export type FooterNoticeProps = { notice: VaultNotice }

export type DeleteDialogProps = {
  open: boolean
  title: string
  onCancel: () => void
  onConfirm: () => void
}
