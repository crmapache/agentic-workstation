import type { Project } from '@shared/workspace'

/** Доска на экране или спрятанная: чей проект и какой лист. */
export type BoardRef = { projectId: string; listId: string }

/** shown - доска перед человеком; null - на её месте выбор шаблона или показать нечего. */
export type BoardStackProps = { shown: BoardRef | null }

export type KeptBoardProps = { project: Project; listId: string; isShown: boolean }
