import type { TFunction } from 'i18next'

import type { FileOpsOutcome } from '@shared/file-ops'

import { splitPath } from '../../lib/path.utils'
import { IS_MAC } from '../../lib/platform'
import type { ActionNotice } from '../../state/action-notice.store'
import type { TreeActionLabel } from './file-tree.types'

type Done = Extract<FileOpsOutcome, { ok: true }>

/** Строки под итогом: сколько ссылок переписано и пропущено, сколько не вышло и почему. */
const detailsOf = (t: TFunction, done: Done): string | undefined => {
  const { references, failed, code } = done

  return (
    [
      references.count > 0
        ? t('fileTree.notices.references', { count: references.count, files: references.files })
        : '',
      references.skipped > 0 ? t('fileTree.notices.skipped', { count: references.skipped }) : '',
      failed > 0 && code
        ? t('fileTree.notices.partial', { count: failed, reason: t(`fileTree.errors.${code}`) })
        : '',
    ]
      .filter(Boolean)
      .join('. ') || undefined
  )
}

/** Заголовок итога действия: что и куда, одним именем или числом. */
const titleOf = (t: TFunction, label: TreeActionLabel, done: Done): string | null => {
  const { moved, added, removed } = done.effect
  const single = (paths: readonly string[]) =>
    paths.length === 1 ? splitPath(paths[0] ?? '').name : null

  if (label === 'create') return null
  if (label === 'trash') {
    const name = single(removed)
    const key = IS_MAC ? 'trashed' : 'trashedWindows'

    return name
      ? t(`fileTree.notices.${key}`, { name })
      : t(`fileTree.notices.${key}Many`, { count: removed.length })
  }
  if (label === 'rename' && moved[0]) {
    return t('fileTree.notices.renamed', { name: splitPath(moved[0].to).name })
  }
  if (label === 'move' && moved[0]) {
    return t('fileTree.notices.moved', {
      count: moved.length,
      folder: splitPath(moved[0].to).folder || '/',
    })
  }

  const shown = [...moved.map(({ to }) => to), ...added]
  const name = single(shown)
  const key = label === 'duplicate' ? 'duplicated' : label === 'copy' ? 'copied' : 'pasted'

  return name
    ? t(`fileTree.notices.${key}`, { name })
    : t(`fileTree.notices.${key}Many`, { count: shown.length })
}

/** Итог действия дерева в угол окна; у создания своего итога нет - новое сразу видно. */
export const outcomeNotice = (
  t: TFunction,
  label: TreeActionLabel,
  done: Done,
): ActionNotice | null => {
  const title = titleOf(t, label, done)

  return title ? { tone: 'success', title, details: detailsOf(t, done) } : null
}

/** Итог отмены и повтора: что отменили, и что из этого не вышло. */
export const revertNotice = (
  t: TFunction,
  direction: 'undo' | 'redo',
  label: TreeActionLabel,
  done: Done,
): ActionNotice => ({
  tone: 'success',
  title: t(direction === 'undo' ? 'fileTree.notices.undone' : 'fileTree.notices.redone', {
    action: t(`fileTree.actions.${label}`),
  }),
  details: detailsOf(t, done),
})
