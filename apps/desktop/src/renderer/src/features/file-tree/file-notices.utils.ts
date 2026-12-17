import type { TFunction } from 'i18next'

import type { FileOpsOutcome } from '@shared/file-ops'

import type { ActionNotice } from '../../state/action-notice.store'

type Done = Extract<FileOpsOutcome, { ok: true }>

/**
 * Что не вышло у действия дерева, которое в целом прошло (ADR 0220): часть набора пропущена или
 * ссылки в файлах, поменявшихся во время переноса, остались старыми. Удача молчит - её видно в
 * самом дереве; null - сказать нечего.
 */
export const shortfallNotice = (t: TFunction, done: Done): ActionNotice | null => {
  const { failed, code, references } = done
  const skipped =
    failed > 0 && code
      ? [t('fileTree.notices.skipped', { count: failed }), t(`fileTree.errors.${code}`)]
      : []
  const stale =
    references.skipped > 0
      ? [
          t('fileTree.notices.staleReferences', { count: references.skipped }),
          t('fileTree.notices.staleReferencesDetails', { count: references.skipped }),
        ]
      : []
  const [title, ...details] = [...skipped, ...stale]

  return title ? { tone: 'danger', title, details: details.join('\n') } : null
}
