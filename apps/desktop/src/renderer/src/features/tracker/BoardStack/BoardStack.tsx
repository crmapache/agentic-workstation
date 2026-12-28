import { useOpenedBoards } from './BoardStack.hooks'
import type { BoardStackProps } from './BoardStack.types'
import { isSameBoard } from './BoardStack.utils'
import { KeptBoard } from './parts/KeptBoard'

/**
 * Виденные доски всех открытых проектов стопкой (ADR 0303): видна одна, остальные спрятаны живыми. Ушёл в
 * другой проект или на другой лист и вернулся - прокрутка и раскрытое на месте.
 */
export const BoardStack = ({ shown }: BoardStackProps) =>
  useOpenedBoards(shown).map(({ project, projectId, listId }) => (
    <KeptBoard
      key={`${projectId}\n${listId}`}
      project={project}
      listId={listId}
      isShown={isSameBoard({ projectId, listId }, shown)}
    />
  ))
