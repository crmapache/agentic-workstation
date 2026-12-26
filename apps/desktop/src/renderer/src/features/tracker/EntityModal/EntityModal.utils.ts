import type { TrackerOp } from '@shared/tracker'

import type { EntityTexts, EntityModalProps } from './EntityModal.types'

/**
 * Правка, которой окно сохраняет лист или колонку. Уносит только тронутые поля: нетронутое не
 * перебьёт правку другого компьютера, сделанную, пока окно было открыто. null - менять нечего.
 */
export const entityOp = (
  editor: EntityModalProps['editor'],
  opened: EntityTexts,
  now: EntityTexts,
): TrackerOp | null => {
  const title = now.title === opened.title ? {} : { title: now.title }
  const isSame = now.subtitle === opened.subtitle

  if (editor.kind === 'list') {
    const fields = { ...title, ...(isSame ? {} : { description: now.subtitle }) }

    return Object.keys(fields).length > 0 ? { kind: 'list.update', id: editor.id, ...fields } : null
  }

  const fields = {
    ...title,
    ...(isSame ? {} : { subtitle: now.subtitle }),
    ...(now.done === null || now.done === opened.done ? {} : { done: now.done }),
  }

  return Object.keys(fields).length > 0 ? { kind: 'group.update', id: editor.id, ...fields } : null
}
