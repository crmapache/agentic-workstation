import { mkdtemp, readdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, vi, expect, describe, afterEach } from 'vitest'

import type {
  QueueItem,
  ScenarioQueue,
  ScenarioStartOutcome,
  ScenarioStartRequest,
  QueuePlaceholderRequest,
} from '@shared/scenario-queues'
import type { Scenario } from '@shared/scenarios'
import type { WorkspaceState } from '@shared/workspace'

import type { SourceLaunch } from '../../connector-source'
import { FileStore } from '../../../cloud/file-store'
import { TrackerRuns } from '../../../tracker/tracker-runs'
import { trackerKit, openComment } from '../../../tracker/tracker-test-kit'
import { WorkstationLink } from '../../../workstation/workstation-link'
import type {
  TasksPort,
  UpdatesPort,
  WorkstationPorts,
} from '../../../workstation/workstation-link'
import type { ScenariosPort } from '../../../remote/bridge/bridge-ports'
import { TRACKER_TOOLS } from './tracker-tools'
import { createWorkstationSource } from './workstation-tools'

const WEB = '/work/web'
const API = '/work/api'

const WORKSPACE: WorkspaceState = {
  projects: [{ id: 'p1', name: 'web', rootPath: WEB }],
  activeProjectId: 'p1',
  recentProjects: [{ name: 'api', rootPath: API }],
}

const IN_WEB: SourceLaunch = { id: 'l1', projectPath: WEB, workDir: WEB, conversationId: 'me' }
const IN_API: SourceLaunch = { id: 'l2', projectPath: API, workDir: API, conversationId: 'api' }
/** Описание карточек проверки: без него новую карточку инструмент не примет (ADR 0298). */
const WHY = 'Why'
const OUTSIDE: SourceLaunch = { id: 'outside', projectPath: '', workDir: '', conversationId: null }

/** Сценарий, который можно запустить: одна стадия с карточкой. */
const scenario = (id: string, inputs: string[]): Scenario =>
  ({
    version: 1,
    id,
    name: id,
    scope: 'project',
    inputs: inputs.map((name, index) => ({
      id: `i${index}`,
      name,
      label: name,
      placeholder: '',
      required: false,
    })),
    head: { provider: 'claude', briefing: '', model: '', effort: '' },
    stages: [
      {
        id: 's1',
        title: 'Stage',
        repeat: 1,
        untilDone: false,
        cards: [{ id: 'c1', title: 'Card', prompt: 'go', slots: [], dod: '', after: '' }],
      },
    ],
  }) as unknown as Scenario

const kits: { service: { close: () => Promise<void> } }[] = []

afterEach(async () => {
  await Promise.all(kits.splice(0).map((kit) => kit.service.close()))
})

type Json = Record<string, unknown> & { id: string }

/**
 * IDE с настоящим трекером на временной книге и настоящей отправкой карточек; сценарии - в
 * памяти: очередь растёт от start, refuseAt - номер постановки, на которой очередь откажет.
 */
const ideOf = async (allowed?: (path: string) => boolean) => {
  const filesRoot = await mkdtemp(join(tmpdir(), 'aw-tool-files-'))
  const store = new FileStore(filesRoot)
  const kit = await trackerKit({ files: store })
  const shelf = [scenario('plan', ['card']), scenario('review', ['card', 'focus'])]
  const queues: ScenarioQueue[] = []
  const started: ScenarioStartRequest[] = []
  const refuse = { at: 0 }
  const fetch = (_path: string, id: string) =>
    Promise.resolve(shelf.find((one) => one.id === id) ?? null)
  const start = (request: ScenarioStartRequest): Promise<ScenarioStartOutcome> => {
    started.push(request)

    if (started.length === refuse.at) return Promise.resolve({ ok: false, code: 'queueBusy' })

    const item = { id: `item-${started.length}`, state: 'waiting' } as QueueItem
    const queue =
      request.target.kind === 'queue'
        ? queues.find((one) => one.id === (request.target as { queueId: string }).queueId)
        : undefined

    if (queue) queue.items.push(item)
    else queues.push({ id: `queue-${started.length}`, items: [item], closedAt: 0 } as ScenarioQueue)

    return Promise.resolve({
      ok: true,
      queueId: queue?.id ?? `queue-${started.length}`,
      itemId: item.id,
    })
  }
  const placed: QueuePlaceholderRequest[] = []
  const placeholder = (request: QueuePlaceholderRequest): Promise<ScenarioStartOutcome> => {
    placed.push(request)

    const item = {
      id: `placeholder-${placed.length}`,
      state: 'waiting',
      placeholder: true,
    } as QueueItem
    const { target } = request
    const queue =
      target.kind === 'queue' ? queues.find((one) => one.id === target.queueId) : undefined
    const queueId = queue?.id ?? `queue-placeholder-${placed.length}`

    if (queue) queue.items.push(item)
    else queues.push({ id: queueId, items: [item], closedAt: 0 } as ScenarioQueue)

    return Promise.resolve({ ok: true, queueId, itemId: item.id })
  }
  const runs = new TrackerRuns(kit.service, {
    fetch,
    start,
    placeholder,
    act: () => Promise.resolve(null),
    queues: () => queues,
    // Текст ждущего элемента проверяет tracker-lock.test.ts.
    retext: () => Promise.resolve(false),
  })
  const ports: WorkstationPorts = {
    projects: { state: () => WORKSPACE, open: vi.fn(() => Promise.resolve(WORKSPACE)) },
    scenarios: {
      fetch,
      queuesView: () => ({ queues, live: [], folders: [] }),
    } as unknown as ScenariosPort,
    tasks: {
      view: () => ({
        tasks: [],
        goals: [],
        runs: [
          { sessionId: 'task-run', taskId: 't1', taskName: 'Daily summary', provider: 'codex' },
        ],
      }),
    } as unknown as TasksPort,
    tracker: {
      board: (place) => kit.service.board(place),
      apply: (place, op, author) => kit.service.apply(place, op, author),
      comments: (place, cardId) => kit.service.comments(place, cardId),
      stagePaths: async (paths) => {
        const files = []
        const refused: string[] = []

        for (const path of paths) {
          try {
            files.push(await store.stageFrom(path))
          } catch {
            refused.push(path)
          }
        }

        return { files, refused }
      },
      discardStaged: (ids) => store.discard(ids),
      localPath: (place, fileId) => {
        const name = kit.book.get(fileId)?.fields.name?.[0]

        return Promise.resolve(
          store.has(fileId) && typeof name === 'string' ? store.pathOf(fileId, name) : null,
        )
      },
      send: (place, request) => runs.send(place, request),
      pathsOf: (id) => kit.service.pathsOf(id),
      cardByNumber: (number) => kit.service.cardByNumber(number),
    },
    panels: () => [],
    calendar: () => null,
    updates: {} as UpdatesPort,
    harness: () => null,
    artifacts: () => {
      throw new Error('артефактов в этой проверке нет')
    },
  }
  const link = new WorkstationLink()

  kits.push(kit)
  link.ports = ports

  const source = createWorkstationSource(link, allowed)
  const call = async (name: string, args: Record<string, unknown>, launch = IN_WEB) => {
    const result = await source.callTool(name, args, undefined, launch)
    const text = result.content[0]?.type === 'text' ? result.content[0].text : ''

    return {
      error: result.isError === true,
      text,
      json: result.isError ? ({} as Json) : (JSON.parse(text) as Json),
    }
  }
  /** Лист канбана и колонка - инструментами, как сделала бы модель. */
  const columns = async (launch = IN_WEB, project?: string) => {
    const where = project ? { project } : {}
    const list = (
      await call(
        'tracker_save_list',
        { ...where, title: 'Release', template: 'board', columns: [{ title: 'Week 1' }] },
        launch,
      )
    ).json as unknown as { id: string; groups: { id: string }[] }

    return { listId: list.id, groupId: list.groups[0]?.id ?? '' }
  }
  const card = async (args: Record<string, unknown>) =>
    (await call('tracker_save_card', { description: WHY, ...args })).json.id
  const tasks = async () => {
    const { json } = await call('tracker_board', {})
    const board = json as unknown as {
      lists: { groups: { tasks: { title: string; waits_for?: { title: string }[] }[] }[] }[]
    }

    return (board.lists[0]?.groups.flatMap((group) => group.tasks) ?? []).map((task) => [
      task.title,
      ...(task.waits_for ?? []).map((one) => one.title),
    ])
  }

  return {
    call,
    columns,
    card,
    tasks,
    started,
    refuse,
    filesRoot,
    service: kit.service,
    book: kit.book,
  }
}

describe('трекер в инструментах самой IDE', () => {
  // Раскладка работы (ADR 0111) живёт только в словах для модели - тест держит её от тихой потери.
  it('описания учат раскладке: одна задача - одна карточка, шаги - подзадачами, ждущая - после своих, лист - с согласия', () => {
    const said = (name: string) =>
      JSON.stringify(TRACKER_TOOLS.find((tool) => tool.name === name) ?? null)

    expect(said('tracker_board')).toContain('A job for a day goes to the weekly list with its due')
    expect(said('tracker_board')).toContain('one task - one card, its steps - its subtasks')
    expect(said('tracker_board')).toContain('only after other tasks are done waits for them')
    expect(said('tracker_add_cards')).toContain('do not make a card of every step')
    expect(said('tracker_comment')).toContain('a subtask with due and waits_for')
    expect(said('tracker_add_cards')).toContain('waits_for_steps')
    expect(said('tracker_save_card')).toContain('it is blocked')
    expect(said('tracker_save_list')).toContain('only when the user asks for it or agrees')
  })

  it('доска коротко: id на каждом уровне, номер карточки, пустое не пишется, срок - как его принимают', async () => {
    const { call, columns, card } = await ideOf()
    const { listId, groupId } = await columns()
    const a = await card({ group_id: groupId, title: 'A', due: '2026-11-21 9:30', priority: 1 })
    const a2 = await card({ group_id: groupId, title: ' A2 ', waits_for: [a], description: 'Why' })

    expect((await call('tracker_board', {})).json).toEqual({
      project_path: WEB,
      lists: [
        {
          id: listId,
          title: 'Release',
          template: 'board',
          groups: [
            {
              id: groupId,
              title: 'Week 1',
              tasks: [
                {
                  id: a,
                  number: 1,
                  title: 'A',
                  description: WHY,
                  due: '2026-11-21 09:30',
                  priority: 1,
                },
                {
                  id: a2,
                  number: 2,
                  title: 'A2',
                  description: 'Why',
                  priority: 4,
                  waits_for: [{ id: a, number: 1, title: 'A' }],
                  blocked: true,
                },
              ],
            },
          ],
        },
      ],
    })
  })

  it('«в работе» словами модели: in_progress ставит и показывает, done снимает (ADR 0158)', async () => {
    const { call, columns, card } = await ideOf()
    const { groupId } = await columns()
    const a = await card({ group_id: groupId, title: 'A' })

    expect((await call('tracker_save_card', { id: a, in_progress: true })).json).toMatchObject({
      id: a,
      in_progress: true,
    })
    expect((await call('tracker_save_card', { id: a, in_progress: 'yes' })).text).toBe(
      '"in_progress" must be true or false',
    )

    const done = await call('tracker_save_card', { id: a, done: true })

    expect(done.json).toMatchObject({ id: a, done: true })
    expect(done.json.in_progress).toBeUndefined()
  })

  it('повтор и запуск в срок словами модели: «сделано» сдвигает срок, а не гасит', async () => {
    const { call, columns, card } = await ideOf()
    const { groupId } = await columns()
    const a = await card({
      group_id: groupId,
      title: 'Report',
      due: '2099-01-05',
      repeat: { unit: 'week', weekdays: ['mon', 'thu'] },
      auto_run: true,
      scenario: { scenario_id: 'plan' },
    })
    const done = await call('tracker_save_card', { id: a, done: true })

    expect(done.json).toMatchObject({
      id: a,
      due: '2099-01-08',
      repeat: { every: 1, unit: 'week', weekdays: ['mon', 'thu'], start: '2099-01-05' },
      auto_run: true,
      note: 'A repeating card: done for this time, its due moved to 2099-01-08.',
    })
    expect(done.json.done).toBeUndefined()
    expect((await call('tracker_save_card', { id: a, repeat: { unit: 'hour' } })).text).toBe(
      '"repeat.unit" is day, week, month, year',
    )
    expect(
      (await call('tracker_save_card', { id: a, repeat: { unit: 'week', weekdays: ['monday'] } }))
        .text,
    ).toBe('"repeat.weekdays" is a list of mon, tue, wed, thu, fri, sat, sun')

    const stopped = await call('tracker_save_card', { id: a, repeat: null, auto_run: false })

    expect([stopped.json.repeat, stopped.json.auto_run, stopped.json.due]).toEqual([
      undefined,
      undefined,
      '2099-01-08',
    ])
  })

  it('правка: только присланное, срок снимается пустым, место - только через tracker_move', async () => {
    const { call, columns, card } = await ideOf()
    const { groupId } = await columns()
    const a = await card({ group_id: groupId, title: 'A', subtitle: 'sub', due: '2026-11-21' })
    const saved = await call('tracker_save_card', { id: a, due: '', priority: 2 })

    expect(saved.json).toEqual({
      id: a,
      number: 1,
      title: 'A',
      subtitle: 'sub',
      description: WHY,
      priority: 2,
    })
    expect((await call('tracker_save_card', { id: a, group_id: groupId })).text).toBe(
      'group_id: to move it, use tracker_move.',
    )
    expect((await call('tracker_save_group', { id: groupId, title: 'Week 2' })).json).toMatchObject(
      {
        id: groupId,
        title: 'Week 2',
      },
    )
  })

  it('пачка из разговора: задачи по порядку, ждущие ниже, ожидание своих по номеру и доски по #, id в ответе', async () => {
    const { call, columns, card, tasks } = await ideOf()
    const { groupId } = await columns()

    await card({ group_id: groupId, title: 'Old' })

    const { json } = await call('tracker_add_cards', {
      group_id: groupId,
      cards: [
        { description: WHY, title: 'Spec', waits_for: ['#1'] },
        { description: WHY, title: 'Build', priority: 2 },
        { description: WHY, title: 'Check', waits_for_steps: [1, 2] },
      ],
    })
    const created = json['created'] as { id: string }[]

    expect(created).toHaveLength(3)
    expect(await tasks()).toEqual([['Old'], ['Build'], ['Spec', 'Old'], ['Check', 'Spec', 'Build']])
  })

  it('пачка с кривой карточкой отказывает до первой созданной и называет её', async () => {
    const { call, columns, tasks } = await ideOf()
    const { groupId } = await columns()
    const badDate = await call('tracker_add_cards', {
      group_id: groupId,
      cards: [
        { description: WHY, title: 'Fine' },
        { description: WHY, title: 'Bad', due: '2026-02-30' },
      ],
    })
    const ahead = await call('tracker_add_cards', {
      group_id: groupId,
      cards: [
        { description: WHY, title: 'A', waits_for_steps: [2] },
        { description: WHY, title: 'B' },
      ],
    })
    const unknown = await call('tracker_add_cards', {
      group_id: groupId,
      cards: [{ description: WHY, title: 'A', waits_for: ['#99'] }],
    })
    const blank = await call('tracker_add_cards', {
      group_id: groupId,
      cards: [{ description: WHY, title: '  ' }],
    })

    expect(badDate.text).toMatch(/^cards\[1\]: The due date is not a real date/)
    expect(ahead.text).toContain('cards[0].waits_for_steps: positions of cards earlier')
    expect(unknown.text).toBe(
      'cards[0]: waits_for: no card #99 on the boards this conversation may see.',
    )
    expect(blank.text).toBe('cards[0]: A title is required: one line, not empty.')
    expect(
      (
        await call('tracker_add_cards', {
          group_id: 'nope',
          cards: [{ description: WHY, title: 'A' }],
        })
      ).text,
    ).toMatch(/^group_id: There is no such item/)
    expect(await tasks()).toEqual([])
  })

  it('перенос: порядок, в другую колонку, колонка на другой лист; чужое место - отказ', async () => {
    const { call, columns, card, tasks } = await ideOf()
    const { listId, groupId } = await columns()
    const a = await card({ group_id: groupId, title: 'A' })
    const b = await card({ group_id: groupId, title: 'B' })
    const c = await card({ group_id: groupId, title: 'C' })

    expect((await call('tracker_move', { kind: 'card', id: c, before_id: a })).json).toEqual({
      moved: c,
      order: [c, a, b],
    })
    const week2 = (await call('tracker_save_group', { list_id: listId, title: 'Week 2' })).json.id

    await call('tracker_move', { kind: 'card', id: b, group_id: week2 })
    expect(await tasks()).toEqual([['C'], ['A'], ['B']])
    expect((await call('tracker_move', { kind: 'card', id: b, before_id: c })).text).toBe(
      `"before_id" ${c} is not there. In order: nothing yet.`,
    )
    expect((await call('tracker_move', { kind: 'list', id: listId, group_id: groupId })).text).toBe(
      'group_id: not a place for a list.',
    )

    const other = (
      await call('tracker_save_list', { title: 'Other', template: 'board', columns: [] })
    ).json.id
    const moved = await call('tracker_move', { kind: 'group', id: week2, list_id: other })

    expect(moved.json).toEqual({ moved: week2, order: [week2] })
  })

  it('недельный лист (ADR 0289): место карточки - срок, перенос называет сдвинутые сроки', async () => {
    const { call, card } = await ideOf()
    const week = (await call('tracker_save_list', { title: 'Weeks', template: 'week' })).json.id
    const reply = await card({ group_id: week, title: 'Reply', due: '2099-12-09 08:00' })

    await card({ group_id: week, title: 'Someday' })

    const friday = `${week}_2099-12-11`

    expect(
      (await call('tracker_move', { kind: 'card', id: reply, group_id: friday })).json,
    ).toEqual({
      moved: reply,
      order: [reply],
      due_moved: [{ id: reply, due: '2099-12-11 08:00' }],
    })
    expect(
      (await call('tracker_move', { kind: 'card', id: reply, group_id: friday })).json,
    ).toEqual({
      moved: reply,
      order: [reply],
    })
    expect((await call('tracker_board', { list_id: week })).json['lists']).toMatchObject([
      {
        template: 'week',
        groups: [
          { id: friday, day: '2099-12-11', tasks: [{ title: 'Reply' }] },
          { id: `${week}_none`, title: 'No date', tasks: [{ title: 'Someday' }] },
        ],
      },
    ])
    expect((await call('tracker_save_group', { list_id: week, title: 'X' })).text).toContain(
      'A weekly list has no columns',
    )
  })

  it('история спрятана: у прошлых недель видно несделанное, history показывает всё', async () => {
    const { call, card } = await ideOf()
    const week = (await call('tracker_save_list', { title: 'Weeks', template: 'week' })).json.id

    await card({ group_id: week, title: 'Old done', due: '2026-01-05', done: true })
    await card({ group_id: week, title: 'Left', due: '2026-01-06' })
    await card({ group_id: week, title: 'Done too', due: '2026-01-06', done: true })

    expect((await call('tracker_board', {})).json['lists']).toMatchObject([
      {
        hidden_done: 1,
        groups: [{ day: '2026-01-06', tasks: [{ title: 'Left' }], hidden_done: 1 }],
      },
    ])

    const [all] = (await call('tracker_board', { history: true })).json['lists'] as Json[]

    expect(all).not.toHaveProperty('hidden_done')
    expect(all?.['groups']).toHaveLength(2)
  })

  it('колонка сделанного: отметка переносит в неё, tracker_save_group её назначает', async () => {
    const { call, columns, card } = await ideOf()
    const { listId, groupId } = await columns()
    const a = await card({ group_id: groupId, title: 'A' })
    const done = (
      await call('tracker_save_group', { list_id: listId, title: 'Closed', done: true })
    ).json

    expect(done).toMatchObject({ title: 'Closed', done_column: true })
    await call('tracker_save_card', { id: a, done: true })
    expect((await call('tracker_card', { card: a })).json).toMatchObject({
      done: true,
      group: { id: done.id, title: 'Closed' },
    })
  })

  it('удаление: лист - в архив с датой и назад, колонка - сразу со всем, что в ней', async () => {
    const { call, columns, card } = await ideOf()
    const { listId, groupId } = await columns()
    const a = await card({ group_id: groupId, title: 'A' })

    expect((await call('tracker_delete', { kind: 'card', id: a })).json).toEqual({ deleted: [a] })

    const archived = await call('tracker_delete', { kind: 'list', id: listId })
    const board = (await call('tracker_board', {})).json

    expect(archived.json['archived']).toBe(listId)
    expect(archived.json['purge_at']).toMatch(/^\d{4}-\d{2}-\d{2}T/)
    expect(board['lists']).toEqual([])
    expect(board['archived']).toEqual([
      expect.objectContaining({
        id: listId,
        title: 'Release',
        purge_at: archived.json['purge_at'],
      }),
    ])
    expect((await call('tracker_save_group', { id: groupId, title: 'X' })).text).toContain(
      'archived: restore it first',
    )
    expect((await call('tracker_restore_list', { id: listId })).json).toEqual({
      restored: listId,
      title: 'Release',
    })
  })

  it('отказы словами: пустой заголовок, нет такого id, приоритет, проект снаружи', async () => {
    const { call, columns } = await ideOf()
    const { groupId } = await columns()

    expect((await call('tracker_save_list', { title: '   ', template: 'board' })).text).toBe(
      'A title is required: one line, not empty.',
    )
    expect((await call('tracker_save_card', { id: 'nope', title: 'x' })).text).toContain(
      'There is no such item of that kind on this board',
    )
    expect(
      (await call('tracker_save_card', { group_id: groupId, title: 'x', priority: 7 })).text,
    ).toBe('"priority" is 1 (most urgent), 2, 3 or 4 (none)')
    expect((await call('tracker_save_card', { title: 'x' })).text).toContain('group_id')
    expect((await call('tracker_board', {}, OUTSIDE)).text).toContain('Name the project')
  })

  it('сценарий карточки: есть на полке, поля его, отвязывается null', async () => {
    const { call, columns, card } = await ideOf()
    const { groupId } = await columns()
    const a = await card({ group_id: groupId, title: 'A' })
    const bind = (scenarioArg: unknown) =>
      call('tracker_save_card', { id: a, scenario: scenarioArg })

    expect((await bind({ scenario_id: 'ghost' })).text).toContain('There is no such scenario')
    expect((await bind({ scenario_id: 'review', inputs: { focuss: 'x' } })).text).toBe(
      'The scenario review has no input focuss. Its inputs: card, focus.',
    )
    expect((await bind({ scenario_id: 'plan', provider: 'antigravity' })).text).toContain(
      'antigravity works only in its own chat',
    )
    expect(
      (await bind({ scenario_id: 'review', inputs: { focus: '{{title}}' } })).json['scenario'],
    ).toEqual({
      scenario_id: 'review',
      scope: 'project',
      inputs: { focus: '{{title}}' },
    })
    expect((await bind(null)).json['scenario']).toBeUndefined()
  })

  it('группа в новую очередь с часами: по порядку доски, пропущенные - с причиной', async () => {
    const { call, columns, card, started } = await ideOf()
    const { groupId } = await columns()
    const plan = { scenario_id: 'plan' }
    const a = await card({ group_id: groupId, title: 'A', scenario: plan })
    const a2 = await card({ group_id: groupId, waits_for: [a], title: 'A2', scenario: plan })
    const b = await card({ group_id: groupId, title: 'B' })
    const c = await card({ group_id: groupId, title: 'C', scenario: plan, done: true })
    const d = await card({ group_id: groupId, waits_for: [b], title: 'D', scenario: plan })
    const hours = { from: '09:00', to: '18:00', days: [1, 2, 3, 4, 5] }
    const sent = await call('tracker_send_to_queue', { group_id: groupId, hours })

    expect(sent.json).toEqual({
      queue_id: 'queue-1',
      sent: [a, a2],
      skipped: [
        { id: b, why: 'no scenario: in the queue as a placeholder the queue passes' },
        {
          id: d,
          why: 'waits for cards the queue will not do before it, for its obstacles, or every subtask left waits - send it once they are done',
        },
        { id: c, why: 'done' },
      ],
    })
    expect(started.map((one) => [one.target, one.hours])).toEqual([
      [
        { kind: 'new', worktree: false },
        { from: 540, to: 1080, days: [1, 2, 3, 4, 5] },
      ],
      [{ kind: 'queue', queueId: 'queue-1' }, undefined],
    ])
    expect(started[0]?.inputs).toEqual({ card: `A\n\n${WHY}` })
    expect((await call('tracker_save_card', { id: a })).json).toMatchObject({
      run: { state: 'waiting', queue_id: 'queue-1', item_id: 'item-1' },
      locked: 'run',
    })
    // Карточка в очереди закрыта: приоритет - отказ словами, текст правится.
    expect((await call('tracker_save_card', { id: a, priority: 1 })).text).toContain(
      'The card is locked',
    )
    expect(
      (await call('tracker_save_card', { id: a, title: 'A!', description: 'note' })).error,
    ).toBe(false)
    expect((await call('tracker_send_to_queue', { group_id: groupId })).text).toContain(
      'Nothing to send',
    )
    expect((await call('tracker_send_to_queue', { card_id: b })).text).toBe(
      `Card ${b} "B": The card has no scenario: bind one first (tracker_save_card scenario). Nothing was sent.`,
    )
    expect((await call('tracker_send_to_queue', {})).text).toBe(
      'Give group_id or card_id - one of them.',
    )
  })

  it('очередь отказала посреди - словами карточка и что уже ушло', async () => {
    const { call, columns, card, refuse } = await ideOf()
    const { groupId } = await columns()
    const x = await card({ group_id: groupId, title: 'X', scenario: { scenario_id: 'plan' } })
    const y = await card({ group_id: groupId, title: 'Y', scenario: { scenario_id: 'plan' } })

    refuse.at = 2

    expect((await call('tracker_send_to_queue', { group_id: groupId })).text).toBe(
      `Card ${y} "Y": The queue is busy right now (a scenario runs or its worktree is being removed). Sent before it, they stay in queue queue-1: ${x}.`,
    )
  })

  it('карточка по ссылке из чата: с местом на доске, кого ждёт и кто ждёт её', async () => {
    const { call, columns, card } = await ideOf()
    const { listId, groupId } = await columns()
    const task = await card({ group_id: groupId, title: 'Fix the warning', description: 'Why' })
    const check = await card({ group_id: groupId, waits_for: [task], title: 'Check later' })
    const read = (await call('tracker_card', { card: `aw://tracker/card/${task}` })).json

    expect(read).toEqual({
      id: task,
      number: 1,
      title: 'Fix the warning',
      description: 'Why',
      priority: 4,
      waited_by: [{ id: check, number: 2, title: 'Check later' }],
      link: `aw://tracker/card/${task}`,
      project_path: WEB,
      list: { id: listId, title: 'Release' },
      group: { id: groupId, title: 'Week 1' },
    })
    expect((await call('tracker_card', { card: check })).json).toMatchObject({
      id: check,
      waits_for: [{ id: task, number: 1, title: 'Fix the warning' }],
      blocked: true,
    })
    expect((await call('tracker_save_card', { id: check, done: true })).text).toContain(
      'The card still waits: for cards that are not done yet',
    )
  })

  it('обстоятельства (ADR 0274): модель пишет их словами и отмечает по тексту', async () => {
    const { call, columns, card } = await ideOf()
    const { groupId } = await columns()
    const task = await card({
      group_id: groupId,
      title: 'Merge',
      obstacles: ['Reply from Kory', { text: 'Release window' }],
    })
    const read = async () => (await call('tracker_card', { card: task })).json

    expect(await read()).toMatchObject({
      obstacles: [{ text: 'Reply from Kory' }, { text: 'Release window' }],
      blocked: true,
    })
    expect((await call('tracker_save_card', { id: task, done: true })).text).toContain(
      'for obstacles that have not happened yet',
    )

    await call('tracker_save_card', {
      id: task,
      obstacles: [{ text: 'Reply from Kory', done: true }, { text: 'Release window' }],
    })
    expect(await read()).toMatchObject({
      obstacles: [{ text: 'Reply from Kory', done: true }, { text: 'Release window' }],
      blocked: true,
    })

    await call('tracker_save_card', { id: task, obstacles: [] })
    expect(await read()).not.toHaveProperty('blocked')

    const refused = await call('tracker_save_card', { id: task, obstacles: [{ done: true }] })

    expect(refused.error).toBe(true)
    expect(refused.text).toContain('text says what the card waits for')
  })

  it('лог карточки (ADR 0236): комментарий с файлом пишет ИИ, tracker_card читает его с путём', async () => {
    const { call, columns, card } = await ideOf()
    const { groupId } = await columns()
    const task = await card({ group_id: groupId, title: 'Fix', description: 'The task' })
    const dir = await mkdtemp(join(tmpdir(), 'aw-tool-shot-'))
    const shot = join(dir, 'before.png')

    await writeFile(shot, 'png')

    expect((await call('tracker_comment', { card: task, text: '  ' })).text).toContain(
      'A comment needs text or at least one file',
    )
    expect((await call('tracker_comment', { card: task, files: ['relative.png'] })).error).toBe(
      true,
    )

    const added = (
      await call('tracker_comment', { card: '#1', text: 'Found the cause', files: [shot] })
    ).json

    expect(added).toMatchObject({ card: task, files: ['before.png'] })

    const read = (await call('tracker_card', { card: task })).json as unknown as {
      description: string
      comments: Record<string, unknown>[]
    }

    expect(read.description).toBe('The task')
    expect(read).toMatchObject({ comment_total: 1 })
    expect(read.comments).toEqual([
      {
        id: added.comment_id,
        author: { provider: 'ai' },
        at: expect.any(String) as string,
        text: 'Found the cause',
        files: [
          {
            name: 'before.png',
            type: 'image/png',
            size: 3,
            path: expect.stringMatching(/before\.png$/) as string,
          },
        ],
      },
    ])
    expect((await call('tracker_board', {})).text).toContain('"comment_count": 1')
  })

  it('открытые комментарии прежних досок (ADR 0237): срок, перенос, решение с источником, сводка дня; новых нет', async () => {
    const { call, columns, card, book } = await ideOf()
    const { groupId } = await columns()
    const task = await card({ group_id: groupId, title: 'Bank case', due: '2026-12-31' })
    const wait = {
      comment_id: openComment(book, task, 'Ждём Машу: окружение с новым BIC', {
        date: '2020-01-01',
        time: '12:00',
      }),
    }
    const promise = { comment_id: openComment(book, task, 'Сообщить банку о релизе') }

    for (const old of [{ open: true }, { due: '2026-12-20' }]) {
      const refused = await call('tracker_comment', { card: task, text: 'x', ...old })

      expect(refused.error).toBe(true)
      expect(refused.text).toContain('tracker_subtasks')
    }

    expect(
      (await call('tracker_update_comment', { comment: promise.comment_id, open: true })).text,
    ).toContain('add a subtask')

    for (let index = 0; index < 22; index += 1)
      await call('tracker_comment', { card: task, text: `log ${index}` })

    const read = (await call('tracker_card', { card: task })).json as unknown as {
      due: string
      comment_total: number
      earlier_comments: number
      open_comments: Record<string, unknown>[]
      comments: unknown[]
    }

    expect(read.due).toBe('2026-12-31')
    expect(read.comment_total).toBe(24)
    expect(read.comments).toHaveLength(20)
    expect(read.earlier_comments).toBe(2)
    expect(read.open_comments).toHaveLength(2)
    expect(read.open_comments).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: wait.comment_id,
          status: 'open',
          due: '2020-01-01 12:00',
          overdue: true,
        }),
        expect.objectContaining({ id: promise.comment_id, status: 'open' }),
      ]),
    )

    const board = (await call('tracker_board', {})).text

    expect(board).toContain('"checks": {')
    expect(board).toContain('"next": "2020-01-01 12:00"')

    const checks = (await call('tracker_checks', {})).json as unknown as {
      checks: { comment_id: string; overdue?: boolean }[]
    }

    expect(checks.checks.map((one) => [one.comment_id, one.overdue ?? false])).toEqual([
      [wait.comment_id, true],
      [promise.comment_id, false],
    ])

    await call('tracker_update_comment', { comment: promise.comment_id, due: '2099-01-02' })
    await call('tracker_resolve_comment', {
      comment: wait.comment_id,
      text: '> Готово\nhttps://chat.example/m/1',
    })

    const after = (await call('tracker_card', { card: task })).json as unknown as {
      open_comments: { id: string; due?: string }[]
      comments: { id: string; status?: string; resolution?: { text: string } }[]
    }

    expect(after.open_comments.map((one) => [one.id, one.due])).toEqual([
      [promise.comment_id, '2099-01-02'],
    ])
    expect(
      (await call('tracker_resolve_comment', { comment: wait.comment_id, text: 'again' })).text,
    ).toContain('Only an open comment can be resolved')
    expect((await call('tracker_reopen_comment', { comment: wait.comment_id })).error).toBe(false)
    expect(
      ((await call('tracker_checks', {})).json as unknown as { checks: unknown[] }).checks,
    ).toHaveLength(2)
  })

  it('решённый комментарий в tracker_card - со строкой решения: кто, когда и как (ADR 0237)', async () => {
    const { call, columns, card, book } = await ideOf()
    const { groupId } = await columns()
    const task = await card({ group_id: groupId, title: 'Case' })
    const wait = { comment_id: openComment(book, task, 'Ждём ответа') }

    await call(
      'tracker_resolve_comment',
      { comment: wait.comment_id, text: 'Ответили: https://chat.example/m/2' },
      { ...IN_WEB, conversationId: 'task-run' },
    )

    const read = (await call('tracker_card', { card: task })).json as unknown as {
      open_comments?: unknown[]
      comments: { status: string; resolution: Record<string, unknown> }[]
    }

    expect(read.open_comments).toBeUndefined()
    expect(read.comments[0]).toMatchObject({
      status: 'resolved',
      resolution: {
        by: { provider: 'codex', via: 'task: Daily summary' },
        text: 'Ответили: https://chat.example/m/2',
      },
    })
  })

  it('отказ комментария не оставляет копий файлов в папке трекера (ADR 0236)', async () => {
    const { call, columns, card, filesRoot } = await ideOf()
    const { groupId } = await columns()
    const task = await card({ group_id: groupId, title: 'Fix' })
    const dir = await mkdtemp(join(tmpdir(), 'aw-tool-shot-'))
    const shot = join(dir, 'shot.png')

    await writeFile(shot, 'png')

    const refused = await call('tracker_comment', { card: task, text: 'x', files: [shot, dir] })

    expect(refused.error).toBe(true)
    expect(await readdir(filesRoot)).toEqual([])
  })

  it('группа по ссылке из чата (ADR 0230): задачи со ссылками, место на доске', async () => {
    const { call, columns, card } = await ideOf()
    const { listId, groupId } = await columns()
    const task = await card({ group_id: groupId, title: 'Fix the warning' })
    const read = (await call('tracker_group', { group: `aw://tracker/group/${groupId}` })).json

    expect(read).toEqual({
      id: groupId,
      title: 'Week 1',
      tasks: [
        {
          id: task,
          number: 1,
          title: 'Fix the warning',
          description: WHY,
          priority: 4,
          link: `aw://tracker/card/${task}`,
        },
      ],
      link: `aw://tracker/group/${groupId}`,
      project_path: WEB,
      list: { id: listId, title: 'Release' },
    })
    expect((await call('tracker_group', { group: 'nope' })).text).toContain('no such group')
  })

  it('карточка по номеру из чата: «#2» и «2» - та же, что по ссылке', async () => {
    const { call, columns, card } = await ideOf()
    const { groupId } = await columns()
    const task = await card({ group_id: groupId, title: 'Fix the warning' })
    const check = await card({ group_id: groupId, title: 'Check later' })

    expect((await call('tracker_card', { card: '#2' })).json).toMatchObject({
      id: check,
      number: 2,
    })
    expect((await call('tracker_card', { card: ' 1 ' })).json).toMatchObject({
      id: task,
      number: 1,
    })
    expect((await call('tracker_card', { card: '#3' })).text).toBe(
      'card: no card #3 on the boards this conversation may see.',
    )
  })

  it('сделанную карточку закрывают тем, чем её назвали в чате: ссылкой или номером, на её доске (ADR 0265)', async () => {
    const { call, columns, card } = await ideOf()
    const { groupId } = await columns()
    const task = await card({ group_id: groupId, title: 'Fix the warning' })
    const away = await columns(OUTSIDE, 'api')
    const other = (
      await call(
        'tracker_save_card',
        { project: 'api', group_id: away.groupId, title: 'API task', description: WHY },
        OUTSIDE,
      )
    ).json.id

    expect(
      (await call('tracker_save_card', { id: `aw://tracker/card/${task}`, done: true })).json,
    ).toMatchObject({ id: task, done: true })
    // Карточка с доски другого проекта: проект называть не надо, как и у комментария.
    expect((await call('tracker_save_card', { id: '#2', done: true })).json).toMatchObject({
      id: other,
      done: true,
    })
    expect((await call('tracker_save_card', { id: '#9', done: true })).text).toBe(
      'id: no card #9 on the boards this conversation may see.',
    )

    const closed = await ideOf((path) => path === WEB)
    const hidden = await closed.columns(OUTSIDE, 'api')
    const secret = (
      await closed.call(
        'tracker_save_card',
        { project: 'api', group_id: hidden.groupId, title: 'Secret', description: WHY },
        OUTSIDE,
      )
    ).json.id

    expect((await closed.call('tracker_save_card', { id: secret, done: true })).error).toBe(true)
  })

  it('карточка чужого проекта - с его путём; закрытый проект и пропавшая - отказ, доски не заводятся', async () => {
    const open = await ideOf()
    const away = await open.columns(OUTSIDE, 'api')
    const id = (
      await open.call(
        'tracker_save_card',
        { project: 'api', group_id: away.groupId, title: 'API task', description: WHY },
        OUTSIDE,
      )
    ).json.id

    expect((await open.call('tracker_card', { card: id })).json['project_path']).toBe(API)
    expect((await open.call('tracker_card', { card: 'nope' })).text).toContain('no such card')
    // Поиск по ссылке не завёл доску проекту разговора: board завёл бы её и отдал в облако.
    expect(open.service.book.binding(WEB)).toBeNull()
    expect((await open.call('tracker_card', { card: id, project: 'web' })).error).toBe(true)

    const closed = await ideOf((path) => path === WEB)
    const hidden = await closed.columns(OUTSIDE, 'api')
    const secret = (
      await closed.call(
        'tracker_save_card',
        { project: 'api', group_id: hidden.groupId, title: 'Secret', description: WHY },
        OUTSIDE,
      )
    ).json.id

    expect((await closed.call('tracker_card', { card: secret })).text).toContain('no such card')
    // Номер карточки закрытого проекта - как номера нет.
    expect((await closed.call('tracker_card', { card: '#1' })).text).toContain('no card #1')
  })

  it('сужение по проектам: чужая доска не видна ни по имени, ни по id, снаружи - видна', async () => {
    const { call, columns } = await ideOf((path) => path === WEB)
    const away = await columns(OUTSIDE, 'api')

    expect((await call('tracker_board', { project: 'api' })).text).toContain('No project api')
    expect((await call('tracker_board', {}, IN_API)).text).toContain('turned off for /work/api')
    expect((await call('tracker_save_list', { id: away.listId, title: 'Mine' })).text).toBe(
      'That id is on the board of another project.',
    )
    expect((await call('tracker_send_to_queue', { group_id: away.groupId })).error).toBe(true)

    const outside = (await call('tracker_board', { project: 'api' }, OUTSIDE)).json

    expect(outside['project_path']).toBe(API)
    expect((outside['lists'] as Json[])[0]?.title).toBe('Release')
  })
})
