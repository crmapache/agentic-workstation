import { PROJECT, SEGMENT } from './route-segments'
import type { Route } from './routes'

/**
 * Экраны заданий по расписанию (ADR 0259) и напоминания себе: задания проекта, прогон, его журнал;
 * новое напоминание - экран машины. Своим модулем, как остальные области: routes.ts у предела размера.
 */
export type JobRoute =
  | { name: 'jobs'; agentId: string; projectKey: string }
  | { name: 'jobRun'; agentId: string; projectKey: string; runId: string }
  | { name: 'jobLog'; agentId: string; projectKey: string; runId: string }
  | { name: 'remind'; agentId: string }

export const JOB_PATTERNS: [RegExp, (parts: string[]) => JobRoute][] = [
  [new RegExp(`^/m/${SEGMENT}/remind$`), ([agentId = '']) => ({ name: 'remind', agentId })],
  [
    new RegExp(`${PROJECT}/jobs$`),
    ([agentId = '', projectKey = '']) => ({ name: 'jobs', agentId, projectKey }),
  ],
  [
    new RegExp(`${PROJECT}/jobs/r/${SEGMENT}$`),
    ([agentId = '', projectKey = '', runId = '']) => ({
      name: 'jobRun',
      agentId,
      projectKey,
      runId,
    }),
  ],
  [
    new RegExp(`${PROJECT}/jobs/r/${SEGMENT}/log$`),
    ([agentId = '', projectKey = '', runId = '']) => ({
      name: 'jobLog',
      agentId,
      projectKey,
      runId,
    }),
  ],
]

export const jobPath = (route: JobRoute): string => {
  if (route.name === 'remind') return `/m/${route.agentId}/remind`

  const jobs = `/m/${route.agentId}/p/${route.projectKey}/jobs`

  switch (route.name) {
    case 'jobs':
      return jobs
    case 'jobRun':
      return `${jobs}/r/${route.runId}`
    case 'jobLog':
      return `${jobs}/r/${route.runId}/log`
  }
}

/** Назад с открытого по ссылке: журнал - к прогону, прогон - к заданиям, напоминание - к ленте. */
export const jobParent = (route: JobRoute): Route => {
  if (route.name === 'remind') return { name: 'notices', agentId: route.agentId }

  const project = { agentId: route.agentId, projectKey: route.projectKey }

  switch (route.name) {
    case 'jobs':
      return { name: 'project', ...project }
    case 'jobRun':
      return { name: 'jobs', ...project }
    case 'jobLog':
      return { name: 'jobRun', ...project, runId: route.runId }
  }
}
