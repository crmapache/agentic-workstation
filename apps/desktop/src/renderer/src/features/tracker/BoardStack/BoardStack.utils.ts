import type { BoardRef } from './BoardStack.types'

export const isSameBoard = (one: BoardRef, other: BoardRef | null): boolean =>
  one.projectId === other?.projectId && one.listId === other.listId

/**
 * Доски, которые держим: виденные раньше и та, что перед человеком, - без досок закрытых проектов.
 * Новая встаёт в конец, прежние не переставляются. Ничего не поменялось - тот же массив.
 */
export const openedBoards = (
  opened: readonly BoardRef[],
  shown: BoardRef | null,
  projectIds: readonly string[],
): readonly BoardRef[] => {
  const isOpen = (board: BoardRef) => projectIds.includes(board.projectId)
  const kept = opened.filter(isOpen)

  if (shown && isOpen(shown) && !kept.some((board) => isSameBoard(board, shown)))
    return [...kept, shown]

  return kept.length === opened.length ? opened : kept
}
