import { PROJECT, SEGMENT } from './route-segments'
import type { Route } from './routes'

/**
 * Экраны правки трекера и календаря (ADR 0259): новая карточка в колонке, правка карточки, список
 * источников календаря и форма одного (sourceId 'new' - новый). Своим модулем, а не строками в
 * routes.ts: тот у предела размера, а у области свои адреса.
 */
export type PlanningEditRoute =
  | { name: 'cardNew'; agentId: string; projectKey: string; groupId: string }
  | { name: 'cardEdit'; agentId: string; projectKey: string; cardId: string }
  | { name: 'calendarSources'; agentId: string }
  | { name: 'calendarSource'; agentId: string; sourceId: string }

const PLANNING_EDIT_NAMES: ReadonlySet<Route['name']> = new Set([
  'cardNew',
  'cardEdit',
  'calendarSources',
  'calendarSource',
])

export const isPlanningEditRoute = (route: Route): route is PlanningEditRoute =>
  PLANNING_EDIT_NAMES.has(route.name)

/** Новый источник в адресе формы. */
export const NEW_SOURCE = 'new'

export const PLANNING_EDIT_PATTERNS: [RegExp, (parts: string[]) => PlanningEditRoute][] = [
  [
    new RegExp(`${PROJECT}/tracker/new/${SEGMENT}$`),
    ([agentId = '', projectKey = '', groupId = '']) => ({
      name: 'cardNew',
      agentId,
      projectKey,
      groupId,
    }),
  ],
  [
    new RegExp(`${PROJECT}/tracker/edit/${SEGMENT}$`),
    ([agentId = '', projectKey = '', cardId = '']) => ({
      name: 'cardEdit',
      agentId,
      projectKey,
      cardId,
    }),
  ],
  [
    new RegExp(`^/m/${SEGMENT}/calendar/sources$`),
    ([agentId = '']) => ({ name: 'calendarSources', agentId }),
  ],
  [
    new RegExp(`^/m/${SEGMENT}/calendar/sources/${SEGMENT}$`),
    ([agentId = '', sourceId = '']) => ({ name: 'calendarSource', agentId, sourceId }),
  ],
]

export const planningEditPath = (route: PlanningEditRoute): string => {
  switch (route.name) {
    case 'cardNew':
      return `/m/${route.agentId}/p/${route.projectKey}/tracker/new/${route.groupId}`
    case 'cardEdit':
      return `/m/${route.agentId}/p/${route.projectKey}/tracker/edit/${route.cardId}`
    case 'calendarSources':
      return `/m/${route.agentId}/calendar/sources`
    case 'calendarSource':
      return `/m/${route.agentId}/calendar/sources/${route.sourceId}`
  }
}

/** Назад с открытого по ссылке: новая карточка - к доске, правка - к карточке, форма - к списку. */
export const planningEditParent = (route: PlanningEditRoute): Route => {
  switch (route.name) {
    case 'cardNew':
      return { name: 'tracker', agentId: route.agentId, projectKey: route.projectKey }
    case 'cardEdit':
      return { ...route, name: 'card' }
    case 'calendarSources':
      return { name: 'calendar', agentId: route.agentId }
    case 'calendarSource':
      return { name: 'calendarSources', agentId: route.agentId }
  }
}
