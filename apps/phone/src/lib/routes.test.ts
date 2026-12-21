import { it, expect, describe } from 'vitest'

import type { Route } from './routes'
import { parentOf, routePath, parseRoute } from './routes'

const AGENT = 'AAAAAAAAAAAAAAAAAAAAAA'

const PROJECT = 'p-BBBBBBBBBBBBBBBBBBBBBB'

/**
 * Примеры адресов - по каждому экрану (Route): экран без примера не соберётся, а «туда и обратно»
 * поймает забытую регулярку разбора. notFound примера не имеет: его адрес - «/», а разбор «/» -
 * экран машин.
 */
const EXAMPLES: { [N in Route['name']]: Extract<Route, { name: N }>[] } = {
  machines: [{ name: 'machines' }],
  pair: [{ name: 'pair' }],
  project: [{ name: 'project', agentId: AGENT, projectKey: PROJECT }],
  newConversation: [{ name: 'newConversation', agentId: AGENT, projectKey: PROJECT }],
  startScenario: [
    { name: 'startScenario', agentId: AGENT, projectKey: PROJECT },
    { name: 'startScenario', agentId: AGENT, projectKey: PROJECT, scenario: 'user:tidy-up' },
  ],
  conversation: [
    {
      name: 'conversation',
      agentId: AGENT,
      projectKey: PROJECT,
      conversationId: '6f1c2b8e-1d2a-4c3b-9e8f-0a1b2c3d4e5f',
    },
  ],
  queue: [{ name: 'queue', agentId: AGENT, projectKey: PROJECT, queueId: 'q_1' }],
  run: [{ name: 'run', agentId: AGENT, projectKey: PROJECT, runId: 'r-1' }],
  board: [{ name: 'board', agentId: AGENT }],
  history: [{ name: 'history', agentId: AGENT, projectKey: PROJECT }],
  accounts: [{ name: 'accounts', agentId: AGENT }],
  connectors: [{ name: 'connectors', agentId: AGENT }],
  search: [{ name: 'search', agentId: AGENT, projectKey: PROJECT }],
  scenarios: [{ name: 'scenarios', agentId: AGENT, projectKey: PROJECT }],
  draft: [{ name: 'draft', agentId: AGENT, projectKey: PROJECT }],
  scenario: [
    { name: 'scenario', agentId: AGENT, projectKey: PROJECT, scope: 'user', scenarioId: 'tidy_up' },
  ],
  schedule: [
    { name: 'schedule', agentId: AGENT, projectKey: PROJECT, scope: 'project', scenarioId: 'tidy' },
  ],
  stepLog: [
    {
      name: 'stepLog',
      agentId: AGENT,
      projectKey: PROJECT,
      runId: 'r-1',
      stepKey: 'build:card-2:3',
    },
    { name: 'stepLog', agentId: AGENT, projectKey: PROJECT, runId: 'r-1', stepKey: 'head' },
  ],
  calendar: [
    { name: 'calendar', agentId: AGENT },
    { name: 'calendar', agentId: AGENT, day: '2026-12-18' },
  ],
  event: [
    {
      name: 'event',
      agentId: AGENT,
      day: '2026-12-18',
      eventKey: '040000008200E00074C5B7101A82E008@outlook.com/2026-12-18T15:30:00Z',
    },
  ],
  tasks: [{ name: 'tasks', agentId: AGENT }],
  tracker: [{ name: 'tracker', agentId: AGENT, projectKey: PROJECT }],
  card: [
    {
      name: 'card',
      agentId: AGENT,
      projectKey: PROJECT,
      cardId: '9dedfc1e-b2aa-40b3-85f5-1d7a6079a4a7',
    },
  ],
  cardNew: [{ name: 'cardNew', agentId: AGENT, projectKey: PROJECT, groupId: 'g_1' }],
  // Карточка с id «new» - не новая карточка: у новой в адресе есть колонка.
  cardEdit: [
    { name: 'cardEdit', agentId: AGENT, projectKey: PROJECT, cardId: 'c-1' },
    { name: 'cardEdit', agentId: AGENT, projectKey: PROJECT, cardId: 'new' },
  ],
  calendarSources: [{ name: 'calendarSources', agentId: AGENT }],
  calendarSource: [
    { name: 'calendarSource', agentId: AGENT, sourceId: 'new' },
    { name: 'calendarSource', agentId: AGENT, sourceId: '6f1c2b8e-1d2a-4c3b' },
  ],
  vault: [{ name: 'vault', agentId: AGENT, projectKey: PROJECT }],
  vaultEntry: [{ name: 'vaultEntry', agentId: AGENT, projectKey: PROJECT, entryId: 'e_1' }],
  changes: [{ name: 'changes', agentId: AGENT, projectKey: PROJECT }],
  // Путь файла с папками, пробелом и скобками - туда и обратно, а не отдельными кусками адреса.
  diff: [
    { name: 'diff', agentId: AGENT, projectKey: PROJECT, path: 'src/app.ts' },
    { name: 'diff', agentId: AGENT, projectKey: PROJECT, path: 'docs/My notes (draft)/[id].md' },
  ],
  notices: [{ name: 'notices', agentId: AGENT }],
  notice: [{ name: 'notice', agentId: AGENT, itemId: '0e0b5a54-7a51-4f43-9d0e-6a1c2b3d4e01' }],
  jobs: [{ name: 'jobs', agentId: AGENT, projectKey: PROJECT }],
  jobRun: [{ name: 'jobRun', agentId: AGENT, projectKey: PROJECT, runId: 'r-1' }],
  jobLog: [{ name: 'jobLog', agentId: AGENT, projectKey: PROJECT, runId: 'r-1' }],
  remind: [{ name: 'remind', agentId: AGENT }],
  notFound: [],
}

const ROUTES: Route[] = Object.values(EXAMPLES).flat()

describe('адреса экранов', () => {
  it('адрес и разбор сходятся для каждого экрана', () => {
    for (const route of ROUTES) expect(parseRoute(routePath(route))).toEqual(route)
  })

  it('незнакомое и кривое - notFound, хвостовая косая черта не мешает', () => {
    expect(parseRoute('/m/../etc')).toEqual({ name: 'notFound' })
    expect(parseRoute('/m/a b/p/c')).toEqual({ name: 'notFound' })
    expect(parseRoute('/pair/')).toEqual({ name: 'pair' })
    // Полка - только проектная или личная; ключ шага с кривым кодом или длиннее протокола - нет.
    expect(parseRoute(`/m/${AGENT}/p/${PROJECT}/s/team/tidy`)).toEqual({ name: 'notFound' })
    expect(parseRoute(`/m/${AGENT}/p/${PROJECT}/r/r-1/log/%E0%A4`)).toEqual({ name: 'notFound' })
    expect(parseRoute(`/m/${AGENT}/p/${PROJECT}/r/r-1/log/${'a'.repeat(201)}`)).toEqual({
      name: 'notFound',
    })
  })

  it('ключ шага в адресе закодирован: двоеточия не ломают адрес', () => {
    const path = routePath({
      name: 'stepLog',
      agentId: AGENT,
      projectKey: PROJECT,
      runId: 'r-1',
      stepKey: 'build:card:1',
    })

    expect(path).toBe(`/m/${AGENT}/p/${PROJECT}/r/r-1/log/build%3Acard%3A1`)
  })

  it('уведомления - вкладка машины, уведомление - к ленте; id с разделителем - не экран', () => {
    expect(parentOf({ name: 'notices', agentId: AGENT })).toEqual({ name: 'machines' })
    expect(parentOf(EXAMPLES.notice[0] as Route)).toEqual({ name: 'notices', agentId: AGENT })
    expect(parseRoute(`/m/${AGENT}/notices/a.b`)).toEqual({ name: 'notFound' })
  })

  it('календарь и задачи - вкладки машины; встреча - к своему дню, карточка - к доске', () => {
    expect(parentOf({ name: 'calendar', agentId: AGENT, day: '2026-12-18' })).toEqual({
      name: 'machines',
    })
    expect(parentOf({ name: 'tasks', agentId: AGENT })).toEqual({ name: 'machines' })
    expect(parentOf(EXAMPLES.event[0] as Route)).toEqual({
      name: 'calendar',
      agentId: AGENT,
      day: '2026-12-18',
    })
    expect(parentOf(EXAMPLES.card[0] as Route)).toEqual({
      name: 'tracker',
      agentId: AGENT,
      projectKey: PROJECT,
    })
    expect(parentOf(EXAMPLES.tracker[0] as Route)).toEqual({
      name: 'project',
      agentId: AGENT,
      projectKey: PROJECT,
    })
  })

  it('ключ встречи закодирован; кривой или пустой день - не экран календаря', () => {
    const path = routePath(EXAMPLES.event[0] as Route)

    expect(path).toContain('/e/040000008200E00074C5B7101A82E008%40outlook.com%2F2026')
    expect(parseRoute(`/m/${AGENT}/calendar/2026-1-18`)).toEqual({ name: 'notFound' })
    expect(parseRoute(`/m/${AGENT}/calendar/2026-12-18/e/%E0%A4%A`)).toEqual({ name: 'notFound' })
  })

  it('назад с открытого по ссылке экрана - к проекту, с проекта - к машинам', () => {
    expect(parentOf(EXAMPLES.queue[0] as Route)).toEqual({
      name: 'project',
      agentId: AGENT,
      projectKey: PROJECT,
    })
    expect(parentOf(EXAMPLES.project[0] as Route)).toEqual({ name: 'machines' })
    // Доска всех очередей - экран машины; история - экран проекта.
    expect(parentOf({ name: 'board', agentId: AGENT })).toEqual({ name: 'machines' })
    expect(parentOf({ name: 'history', agentId: AGENT, projectKey: PROJECT })).toEqual({
      name: 'project',
      agentId: AGENT,
      projectKey: PROJECT,
    })
    // Экраны машины - к машинам; сценарий - к полкам, расписание - к сценарию, журнал - к прогону.
    expect(parentOf({ name: 'accounts', agentId: AGENT })).toEqual({ name: 'machines' })
    expect(
      parentOf({
        name: 'scenario',
        agentId: AGENT,
        projectKey: PROJECT,
        scope: 'user',
        scenarioId: 'a',
      }),
    ).toEqual({ name: 'scenarios', agentId: AGENT, projectKey: PROJECT })
    expect(
      parentOf({
        name: 'schedule',
        agentId: AGENT,
        projectKey: PROJECT,
        scope: 'user',
        scenarioId: 'a',
      }),
    ).toEqual({
      name: 'scenario',
      agentId: AGENT,
      projectKey: PROJECT,
      scope: 'user',
      scenarioId: 'a',
    })
    expect(
      parentOf({
        name: 'stepLog',
        agentId: AGENT,
        projectKey: PROJECT,
        runId: 'r',
        stepKey: 'head',
      }),
    ).toEqual({ name: 'run', agentId: AGENT, projectKey: PROJECT, runId: 'r' })
  })
})
