import type { TrackerSubtask, TrackerSubtaskDraft } from '@shared/tracker-subtasks'

const BOX = /^[-*•]\s*\[( |x)\]\s*/i
const MARKER = /^(?:[-*•]|\d+[.)])\s+/

/**
 * Вставленный или набранный текст подзадачами - по одной на строку: маркеры списков уходят, «[x]»
 * ставит галочку. Пустые строки пропускаются.
 */
export const subtaskLines = (text: string): TrackerSubtaskDraft[] =>
  text.split('\n').flatMap((raw) => {
    const line = raw.trim()
    const box = BOX.exec(line)
    const clean = line.replace(box ? BOX : MARKER, '').trim()

    return clean ? [{ text: clean, done: box?.[1]?.toLowerCase() === 'x' }] : []
  })

/**
 * Сосед, перед которым встаёт подзадача (null - в конец); undefined - она и так там, правки нет.
 */
export const placeOf = (
  list: readonly Pick<TrackerSubtask, 'id'>[],
  movedId: string,
  over: { id: string; side: 'before' | 'after' },
): string | null | undefined => {
  const rest = list.filter((one) => one.id !== movedId)
  const at = rest.findIndex((one) => one.id === over.id)

  if (at < 0) return undefined

  const beforeId = rest[over.side === 'before' ? at : at + 1]?.id ?? null
  const now = list[list.findIndex((one) => one.id === movedId) + 1]?.id ?? null

  return beforeId === now ? undefined : beforeId
}
