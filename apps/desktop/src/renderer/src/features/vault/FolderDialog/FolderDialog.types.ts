import type { SecretScope, SecretFolderView } from '@shared/secrets'

export type FolderDialogProps = {
  /** Раздел новой папки; у переименования - раздел самой папки. */
  scope: SecretScope
  /** null - новая папка. */
  folder: SecretFolderView | null
}
