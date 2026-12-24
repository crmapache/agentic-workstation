import type { DatabaseSync } from 'node:sqlite'

import type { StatsPersonProjectRow } from '@shared/statistics'

import type { Scope } from './query-scope'
import { agentWhere, humanWhere, CHAT_PROMPTS } from './query-scope'

type ProjectCount = { project: string | null; count: number }

/**
 * Где работал человек за период: минуты у окна и его сообщения в чатах IDE по проектам.
 * Минуту, в которую он перешёл из проекта в проект, считают оба, поэтому сумма строк бывает
 * чуть больше присутствия в сводке. Порядок - по времени, окно может переставить по сообщениям.
 */
export const queryPersonProjects = (db: DatabaseSync, scope: Scope): StatsPersonProjectRow[] => {
  const human = humanWhere(scope)
  const agent = agentWhere(scope)
  const table = new Map<string | null, StatsPersonProjectRow>()
  const rowOf = (project: string | null): StatsPersonProjectRow => {
    const row = table.get(project) ?? { project, presenceMinutes: 0, prompts: 0 }

    table.set(project, row)

    return row
  }

  for (const row of db
    .prepare(
      `SELECT places.project AS project, COUNT(DISTINCT minute) AS count
       FROM presence LEFT JOIN places ON places.id = presence.place
       WHERE ${human.sql} GROUP BY places.project`,
    )
    .all(human.params) as ProjectCount[]) {
    rowOf(row.project).presenceMinutes = row.count
  }

  for (const row of db
    .prepare(
      `SELECT places.project AS project, COUNT(*) AS count
       FROM prompts LEFT JOIN places ON places.id = prompts.place
       WHERE ${CHAT_PROMPTS} AND ${agent.sql} GROUP BY places.project`,
    )
    .all(agent.params) as ProjectCount[]) {
    rowOf(row.project).prompts = row.count
  }

  return [...table.values()].sort(
    (a, b) => b.presenceMinutes - a.presenceMinutes || b.prompts - a.prompts,
  )
}
