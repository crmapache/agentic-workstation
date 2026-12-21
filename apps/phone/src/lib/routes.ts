import { deskPath, deskParent, isDeskRoute, DESK_PATTERNS, type DeskRoute } from './desk-routes'
import type { JobRoute } from './job-routes'
import { jobPath, jobParent, JOB_PATTERNS } from './job-routes'
import type { PlanningEditRoute } from './planning-routes'
import {
  planningEditPath,
  planningEditParent,
  isPlanningEditRoute,
  PLANNING_EDIT_PATTERNS,
} from './planning-routes'
import { PROJECT, SEGMENT } from './route-segments'

export type ShelfScope = 'project' | 'user'

/**
 * Экраны телефона - адресами: назад и вперёд работают, как в любом браузере, а открытый
 * разговор переживает перезагрузку. Релей отдаёт оболочку на любой адрес, что не файл.
 * Идентификаторы в адресе - те, что назвала IDE: адрес IDE, ключ проекта, id разговора,
 * очереди, прогона, сценария и ключ шага. Путей на диске в них нет.
 */
export type Route =
  | { name: 'machines' }
  | { name: 'pair' }
  | { name: 'project'; agentId: string; projectKey: string }
  | { name: 'board'; agentId: string }
  | { name: 'accounts'; agentId: string }
  | { name: 'connectors'; agentId: string }
  | { name: 'history'; agentId: string; projectKey: string }
  | { name: 'search'; agentId: string; projectKey: string }
  | { name: 'newConversation'; agentId: string; projectKey: string }
  /** scenario - `scope:id` сценария, выбранного заранее (со страницы сценария). */
  | { name: 'startScenario'; agentId: string; projectKey: string; scenario?: string }
  | { name: 'scenarios'; agentId: string; projectKey: string }
  | { name: 'scenario'; agentId: string; projectKey: string; scope: ShelfScope; scenarioId: string }
  | { name: 'schedule'; agentId: string; projectKey: string; scope: ShelfScope; scenarioId: string }
  | { name: 'draft'; agentId: string; projectKey: string }
  | { name: 'conversation'; agentId: string; projectKey: string; conversationId: string }
  | { name: 'queue'; agentId: string; projectKey: string; queueId: string }
  | { name: 'run'; agentId: string; projectKey: string; runId: string }
  | { name: 'stepLog'; agentId: string; projectKey: string; runId: string; stepKey: string }
  /** day - «YYYY-MM-DD» по часам телефона; нет - сегодня. */
  | { name: 'calendar'; agentId: string; day?: string }
  /** eventKey - ключ встречи, каким его назвала IDE; day - день недели, где её искать. */
  | { name: 'event'; agentId: string; day: string; eventKey: string }
  | { name: 'tasks'; agentId: string }
  | { name: 'tracker'; agentId: string; projectKey: string }
  | { name: 'card'; agentId: string; projectKey: string; cardId: string }
  /** Правка карточки трекера и источников календаря (ADR 0259): planning-routes.ts. */
  | PlanningEditRoute
  /** Хранилище и изменения проекта (ADR 0260, 0261): desk-routes.ts. */
  | DeskRoute
  /** Задания по расписанию и напоминание себе (ADR 0259): job-routes.ts. */
  | JobRoute
  /** Уведомления IDE (ADR 0245): лента машины и одно уведомление по id, каким его назвала IDE. */
  | { name: 'notices'; agentId: string }
  | { name: 'notice'; agentId: string; itemId: string }
  | { name: 'notFound' }

const SCOPE = '(project|user)'

/**
 * Ключ шага прогона - `этап:карточка:проход` или `head`: в адресе он закодирован
 * (encodeURIComponent), поэтому в куске есть `%`. Раскодированный не длиннее STEP_KEY протокола.
 */
const STEP_SEGMENT = '([A-Za-z0-9_*%.~-]{1,600})'

const STEP_KEY_MAX = 200

/** День календаря в адресе. */
const DAY = '(\\d{4}-\\d{2}-\\d{2})'

/** Ключ встречи: uid и начало повтора бывают длинными, раскодированный - не длиннее этого. */
const EVENT_KEY_MAX = 400

/** Ключ шага из адреса; кривой код или слишком длинный - null, экран не найден. */
const decodeStepKey = (raw: string, max = STEP_KEY_MAX): string | null => {
  try {
    const key = decodeURIComponent(raw)

    return key.length > 0 && key.length <= max ? key : null
  } catch {
    return null
  }
}

const asScope = (value: string): ShelfScope => (value === 'user' ? 'user' : 'project')

const PATTERNS: [RegExp, (parts: string[]) => Route][] = [
  [/^\/$/, () => ({ name: 'machines' })],
  [/^\/pair$/, () => ({ name: 'pair' })],
  [new RegExp(`^/m/${SEGMENT}/queues$`), ([agentId = '']) => ({ name: 'board', agentId })],
  [new RegExp(`^/m/${SEGMENT}/accounts$`), ([agentId = '']) => ({ name: 'accounts', agentId })],
  [new RegExp(`^/m/${SEGMENT}/connectors$`), ([agentId = '']) => ({ name: 'connectors', agentId })],
  [new RegExp(`^/m/${SEGMENT}/tasks$`), ([agentId = '']) => ({ name: 'tasks', agentId })],
  [new RegExp(`^/m/${SEGMENT}/calendar$`), ([agentId = '']) => ({ name: 'calendar', agentId })],
  [new RegExp(`^/m/${SEGMENT}/notices$`), ([agentId = '']) => ({ name: 'notices', agentId })],
  [
    new RegExp(`^/m/${SEGMENT}/notices/${SEGMENT}$`),
    ([agentId = '', itemId = '']) => ({ name: 'notice', agentId, itemId }),
  ],
  [
    new RegExp(`^/m/${SEGMENT}/calendar/${DAY}$`),
    ([agentId = '', day = '']) => ({ name: 'calendar', agentId, day }),
  ],
  [
    new RegExp(`^/m/${SEGMENT}/calendar/${DAY}/e/${STEP_SEGMENT}$`),
    ([agentId = '', day = '', raw = '']) => {
      const eventKey = decodeStepKey(raw, EVENT_KEY_MAX)

      return eventKey === null ? { name: 'notFound' } : { name: 'event', agentId, day, eventKey }
    },
  ],
  [
    new RegExp(`${PROJECT}/tracker$`),
    ([agentId = '', projectKey = '']) => ({ name: 'tracker', agentId, projectKey }),
  ],
  [
    new RegExp(`${PROJECT}/tracker/${SEGMENT}$`),
    ([agentId = '', projectKey = '', cardId = '']) => ({
      name: 'card',
      agentId,
      projectKey,
      cardId,
    }),
  ],
  ...PLANNING_EDIT_PATTERNS,
  ...DESK_PATTERNS,
  ...JOB_PATTERNS,
  [
    new RegExp(`${PROJECT}/search$`),
    ([agentId = '', projectKey = '']) => ({ name: 'search', agentId, projectKey }),
  ],
  [
    new RegExp(`${PROJECT}/scenarios$`),
    ([agentId = '', projectKey = '']) => ({ name: 'scenarios', agentId, projectKey }),
  ],
  [
    new RegExp(`${PROJECT}/draft$`),
    ([agentId = '', projectKey = '']) => ({ name: 'draft', agentId, projectKey }),
  ],
  [
    new RegExp(`${PROJECT}/s/${SCOPE}/${SEGMENT}$`),
    ([agentId = '', projectKey = '', scope = '', scenarioId = '']) => ({
      name: 'scenario',
      agentId,
      projectKey,
      scope: asScope(scope),
      scenarioId,
    }),
  ],
  [
    new RegExp(`${PROJECT}/schedule/${SCOPE}/${SEGMENT}$`),
    ([agentId = '', projectKey = '', scope = '', scenarioId = '']) => ({
      name: 'schedule',
      agentId,
      projectKey,
      scope: asScope(scope),
      scenarioId,
    }),
  ],
  [
    new RegExp(`${PROJECT}/start/${SCOPE}/${SEGMENT}$`),
    ([agentId = '', projectKey = '', scope = '', scenarioId = '']) => ({
      name: 'startScenario',
      agentId,
      projectKey,
      scenario: `${scope}:${scenarioId}`,
    }),
  ],
  [
    new RegExp(`${PROJECT}/r/${SEGMENT}/log/${STEP_SEGMENT}$`),
    ([agentId = '', projectKey = '', runId = '', raw = '']) => {
      const stepKey = decodeStepKey(raw)

      return stepKey === null
        ? { name: 'notFound' }
        : { name: 'stepLog', agentId, projectKey, runId, stepKey }
    },
  ],
  [
    new RegExp(`^/m/${SEGMENT}/p/${SEGMENT}/history$`),
    ([agentId = '', projectKey = '']) => ({ name: 'history', agentId, projectKey }),
  ],
  [
    new RegExp(`^/m/${SEGMENT}/p/${SEGMENT}$`),
    ([agentId = '', projectKey = '']) => ({ name: 'project', agentId, projectKey }),
  ],
  [
    new RegExp(`^/m/${SEGMENT}/p/${SEGMENT}/new$`),
    ([agentId = '', projectKey = '']) => ({ name: 'newConversation', agentId, projectKey }),
  ],
  [
    new RegExp(`^/m/${SEGMENT}/p/${SEGMENT}/start$`),
    ([agentId = '', projectKey = '']) => ({ name: 'startScenario', agentId, projectKey }),
  ],
  [
    new RegExp(`^/m/${SEGMENT}/p/${SEGMENT}/c/${SEGMENT}$`),
    ([agentId = '', projectKey = '', conversationId = '']) => ({
      name: 'conversation',
      agentId,
      projectKey,
      conversationId,
    }),
  ],
  [
    new RegExp(`^/m/${SEGMENT}/p/${SEGMENT}/q/${SEGMENT}$`),
    ([agentId = '', projectKey = '', queueId = '']) => ({
      name: 'queue',
      agentId,
      projectKey,
      queueId,
    }),
  ],
  [
    new RegExp(`^/m/${SEGMENT}/p/${SEGMENT}/r/${SEGMENT}$`),
    ([agentId = '', projectKey = '', runId = '']) => ({ name: 'run', agentId, projectKey, runId }),
  ],
]

export const parseRoute = (path: string): Route => {
  const clean = path.length > 1 ? path.replace(/\/+$/, '') : path

  for (const [pattern, build] of PATTERNS) {
    const match = pattern.exec(clean)

    if (match) return build(match.slice(1))
  }

  return { name: 'notFound' }
}

export const routePath = (route: Route): string => {
  if (isDeskRoute(route)) return deskPath(route)
  if (isPlanningEditRoute(route)) return planningEditPath(route)

  switch (route.name) {
    case 'machines':
    case 'notFound':
      return '/'
    case 'pair':
      return '/pair'
    case 'project':
      return `/m/${route.agentId}/p/${route.projectKey}`
    case 'board':
      return `/m/${route.agentId}/queues`
    case 'accounts':
      return `/m/${route.agentId}/accounts`
    case 'connectors':
      return `/m/${route.agentId}/connectors`
    case 'history':
      return `/m/${route.agentId}/p/${route.projectKey}/history`
    case 'search':
      return `/m/${route.agentId}/p/${route.projectKey}/search`
    case 'newConversation':
      return `/m/${route.agentId}/p/${route.projectKey}/new`
    case 'startScenario':
      return `/m/${route.agentId}/p/${route.projectKey}/start${
        route.scenario ? `/${route.scenario.replace(':', '/')}` : ''
      }`
    case 'scenarios':
      return `/m/${route.agentId}/p/${route.projectKey}/scenarios`
    case 'scenario':
      return `/m/${route.agentId}/p/${route.projectKey}/s/${route.scope}/${route.scenarioId}`
    case 'schedule':
      return `/m/${route.agentId}/p/${route.projectKey}/schedule/${route.scope}/${route.scenarioId}`
    case 'draft':
      return `/m/${route.agentId}/p/${route.projectKey}/draft`
    case 'conversation':
      return `/m/${route.agentId}/p/${route.projectKey}/c/${route.conversationId}`
    case 'queue':
      return `/m/${route.agentId}/p/${route.projectKey}/q/${route.queueId}`
    case 'run':
      return `/m/${route.agentId}/p/${route.projectKey}/r/${route.runId}`
    case 'stepLog':
      return `/m/${route.agentId}/p/${route.projectKey}/r/${route.runId}/log/${encodeURIComponent(route.stepKey)}`
    case 'calendar':
      return `/m/${route.agentId}/calendar${route.day ? `/${route.day}` : ''}`
    case 'event':
      return `/m/${route.agentId}/calendar/${route.day}/e/${encodeURIComponent(route.eventKey)}`
    case 'tasks':
      return `/m/${route.agentId}/tasks`
    case 'tracker':
      return `/m/${route.agentId}/p/${route.projectKey}/tracker`
    case 'card':
      return `/m/${route.agentId}/p/${route.projectKey}/tracker/${route.cardId}`
    case 'jobs':
    case 'jobRun':
    case 'jobLog':
    case 'remind':
      return jobPath(route)
    case 'notices':
      return `/m/${route.agentId}/notices`
    case 'notice':
      return `/m/${route.agentId}/notices/${route.itemId}`
  }
}

/**
 * Куда ведёт «назад», если пришли не изнутри приложения (открыли адрес из закладки): экран
 * машины (и вкладки календаря, задач и уведомлений) - к машинам, сценарий - к полкам, расписание - к
 * сценарию, журнал шага - к прогону, встреча - к её дню, карточка - к доске, уведомление - к ленте,
 * остальное - к проекту.
 */
export const parentOf = (route: Route): Route => {
  if (isDeskRoute(route)) return deskParent(route)
  if (isPlanningEditRoute(route)) return planningEditParent(route)

  switch (route.name) {
    case 'machines':
    case 'pair':
    case 'notFound':
    case 'project':
    case 'board':
    case 'accounts':
    case 'connectors':
    case 'calendar':
    case 'tasks':
    case 'notices':
      return { name: 'machines' }
    case 'notice':
      return { name: 'notices', agentId: route.agentId }
    case 'event':
      return { name: 'calendar', agentId: route.agentId, day: route.day }
    case 'card':
      return { name: 'tracker', agentId: route.agentId, projectKey: route.projectKey }
    case 'jobs':
    case 'jobRun':
    case 'jobLog':
    case 'remind':
      return jobParent(route)
    case 'scenario':
      return { name: 'scenarios', agentId: route.agentId, projectKey: route.projectKey }
    case 'schedule':
      return { ...route, name: 'scenario' }
    case 'stepLog':
      return {
        name: 'run',
        agentId: route.agentId,
        projectKey: route.projectKey,
        runId: route.runId,
      }
    default:
      return { name: 'project', agentId: route.agentId, projectKey: route.projectKey }
  }
}
