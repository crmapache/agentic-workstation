import { it, expect, describe, afterEach } from 'vitest'

import type { WorkspaceState } from '@shared/workspace'

import type { NativeCall } from '../native-tools'
import { trackerKit, openComment } from '../../../tracker/tracker-test-kit'
import type { WorkstationPorts } from '../../../workstation/workstation-link'
import { TRACKER_TOOLS } from './tracker-tools'

const ROOT = '/work/app'
const WORKSPACE: WorkspaceState = {
  projects: [{ id: 'app', name: 'app', rootPath: ROOT }],
  activeProjectId: 'app',
  recentProjects: [],
}
const CALL = { launch: { projectPath: ROOT, provider: 'claude' } } as unknown as NativeCall

/** Описание карточек проверки: без него новую карточку инструмент не примет (ADR 0298). */
const WHY = 'Why'

type Json = Record<string, unknown>
type Step = { id: string; text: string; done?: boolean; due?: string; waits_for?: string }

const kits: Awaited<ReturnType<typeof trackerKit>>[] = []

afterEach(async () => {
  await Promise.all(kits.splice(0).map((kit) => kit.service.close()))
})

/** Инструменты трекера прямо, мимо шлюза: доска с неделей и канбаном. */
const toolsKit = async () => {
  const kit = await trackerKit()

  kits.push(kit)

  const ports = {
    projects: { state: () => WORKSPACE },
    scenarios: { fetch: () => Promise.resolve(null) },
    tasks: { view: () => ({ tasks: [], goals: [], runs: [] }) },
    panels: () => [],
    tracker: {
      board: (place) => kit.service.board(place),
      apply: (place, op, author) => kit.service.apply(place, op, author),
      comments: (place, cardId) => kit.service.comments(place, cardId),
      pathsOf: (id) => kit.service.pathsOf(id),
      cardByNumber: (number) => kit.service.cardByNumber(number),
    } satisfies Partial<WorkstationPorts['tracker']>,
  } as unknown as WorkstationPorts
  const call = async (name: string, args: Json): Promise<Json> => {
    const tool = TRACKER_TOOLS.find((one) => one.name === name)

    if (!tool) throw new Error(`нет инструмента ${name}`)

    return (await tool.run(args, ports, CALL)) as Json
  }
  const refusal = (name: string, args: Json): Promise<string> =>
    call(name, args).then(
      () => 'прошло',
      (error: Error) => error.message,
    )
  const listId = (await call('tracker_save_list', { title: 'Weeks', template: 'week' }))
    .id as string
  const board = (await call('tracker_save_list', { title: 'Board', template: 'board' })) as {
    groups: { id: string }[]
  }
  const groupId = board.groups[0]?.id ?? ''
  const make = async (args: Json) =>
    (await call('tracker_save_card', { group_id: groupId, description: WHY, ...args })) as {
      id: string
      subtasks: Step[]
    }

  return { ...kit, call, refusal, listId, groupId, doneId: board.groups[2]?.id ?? '', make }
}

describe('подзадачи в инструментах (ADR 0296)', () => {
  it('карточка заводится сразу с подзадачами - и пачкой; ответ отдаёт их с id', async () => {
    const { call, make, groupId } = await toolsKit()
    const card = await make({
      title: 'Release',
      subtasks: ['Build', { text: 'Ship', due: '2026-12-30 10:00', waits_for: 'Nathan' }],
    })

    expect(card.subtasks).toEqual([
      { id: card.subtasks[0]?.id, text: 'Build' },
      { id: card.subtasks[1]?.id, text: 'Ship', due: '2026-12-30 10:00', waits_for: 'Nathan' },
    ])
    expect(card.subtasks.every((one) => one.id !== '')).toBe(true)

    const { created } = (await call('tracker_add_cards', {
      group_id: groupId,
      cards: [
        { description: WHY, title: 'A', subtasks: ['one', 'two'] },
        { description: WHY, title: 'B' },
      ],
    })) as { created: { id: string }[] }

    expect((await call('tracker_card', { card: created[0]?.id })).subtasks).toHaveLength(2)
    expect((await call('tracker_card', { card: created[1]?.id })).subtasks).toBeUndefined()
  })

  it('пачка с кривой подзадачей отказывает до первой карточки', async () => {
    const { call, refusal, groupId } = await toolsKit()
    const words = await refusal('tracker_add_cards', {
      group_id: groupId,
      cards: [
        { description: WHY, title: 'A' },
        { description: WHY, title: 'B', subtasks: ['x'.repeat(201)] },
      ],
    })

    expect(words).toContain('cards[1]')
    expect(words).toContain('a subtask up to 200')
    expect(JSON.stringify(await call('tracker_board', {}))).not.toContain('"title":"A"')
  })

  it('замена шага: новые встают на место убранного, а не в конец; своё же место - отказ', async () => {
    const { call, refusal, make } = await toolsKit()
    const card = await make({ title: 'Release', subtasks: ['a', 'big', 'c'] })
    const big = card.subtasks[1]?.id
    const after = (await call('tracker_subtasks', {
      card: card.id,
      remove: [big],
      add: ['big 1', 'big 2'],
      add_before: big,
    })) as { subtasks: Step[] }

    expect(after.subtasks.map((one) => one.text)).toEqual(['a', 'big 1', 'big 2', 'c'])

    const first = after.subtasks[0]?.id

    expect(
      await refusal('tracker_subtasks', {
        card: card.id,
        change: [{ id: first, before_id: first }],
      }),
    ).toContain('the subtask itself')
  })

  it('правка по одной: отметить, снять «ждём», переставить, убрать, добавить; чужой id - отказ со списком', async () => {
    const { call, refusal, make } = await toolsKit()
    const card = await make({
      title: 'Release',
      subtasks: ['Build', { text: 'Ship', waits_for: 'Nathan' }, 'Notes'],
    })
    const [build, ship, notes] = card.subtasks
    const after = (await call('tracker_subtasks', {
      card: '#1',
      change: [
        { id: build?.id, done: true },
        { id: ship?.id, waits_for: '', due: '2026-12-30', text: 'Ship it', before_id: '' },
      ],
      remove: [notes?.id],
      add: ['Announce'],
      add_before: ship?.id,
    })) as { subtasks: Step[]; added: string[] }

    expect(after.subtasks.map(({ id: _id, ...one }) => one)).toEqual([
      { text: 'Build', done: true },
      { text: 'Announce' },
      { text: 'Ship it', due: '2026-12-30' },
    ])
    expect(after.added).toEqual([after.subtasks[1]?.id])

    const other = await make({ title: 'Other', subtasks: ['Else'] })
    const words = await refusal('tracker_subtasks', {
      card: card.id,
      change: [
        { id: ship?.id, done: true },
        { id: other.subtasks[0]?.id, done: true },
      ],
    })

    expect(words).toContain('Not subtasks of this card')
    expect(words).toContain('"Ship it"')
    // Отказ - до первой правки: своя подзадача не отмечена.
    expect(JSON.stringify(await call('tracker_card', { card: card.id }))).not.toContain(
      '"text":"Ship it","done":true',
    )
    expect(await refusal('tracker_subtasks', { card: card.id })).toContain('nothing to do')
    expect(await refusal('tracker_save_card', { id: card.id, subtasks: ['x'] })).toContain(
      'tracker_subtasks',
    )
  })

  it('закрыть с неотмеченными нельзя: отказ называет, что осталось, - и у правки, и у переноса', async () => {
    const { call, refusal, make, doneId } = await toolsKit()
    const card = await make({
      title: 'Release',
      subtasks: ['Build', { text: 'Ship', waits_for: 'Nathan' }],
    })
    const [build, ship] = card.subtasks

    for (const words of [
      await refusal('tracker_save_card', { id: card.id, done: true }),
      await refusal('tracker_move', { kind: 'card', id: card.id, group_id: doneId }),
    ]) {
      expect(words).toContain(`"Build" - id ${build?.id}`)
      expect(words).toContain(`"Ship" (waits for Nathan) - id ${ship?.id}`)
    }

    const over = await call('tracker_subtasks', {
      card: card.id,
      change: card.subtasks.map(({ id }) => ({ id, done: true })),
    })

    expect(over['note']).toContain('close it: tracker_save_card')
    expect((await call('tracker_save_card', { id: card.id, done: true })).done).toBe(true)
    // Новый шаг у сделанной открывает её снова, и модель об этом знает.
    expect((await call('tracker_subtasks', { card: card.id, add: ['More'] }))['note']).toContain(
      'open again',
    )
  })

  it('доска - счётом, ближайшим днём и чего ждут; день карточки - когда он не срок', async () => {
    const { call, listId } = await toolsKit()

    await call('tracker_save_card', {
      group_id: listId,
      title: 'Report',
      description: WHY,
      due: '2099-01-09',
      subtasks: [
        { text: 'Send', done: true, due: '2020-01-01' },
        { text: 'Merge', due: '2099-01-07', waits_for: 'Nathan' },
        { text: 'Notes' },
      ],
    })

    const { lists } = (await call('tracker_board', { list_id: listId })) as {
      lists: { groups: { day: string; tasks: Json[] }[] }[]
    }
    const [group] = lists[0]?.groups ?? []

    expect(group?.day).toBe('2099-01-07')
    expect(group?.tasks[0]).toMatchObject({
      due: '2099-01-09',
      day: '2099-01-07',
      subtasks: { done: 1, total: 3, next: '2099-01-07', waits_for: ['Nathan'] },
    })
    expect(JSON.stringify(lists)).not.toContain('Notes')
  })

  it('tracker_checks: просроченные и ждущие подзадачи доски вместе с прежними комментариями', async () => {
    const { call, make, book } = await toolsKit()
    const card = await make({
      title: 'Release',
      subtasks: [
        { text: 'Late', due: '2020-01-02' },
        { text: 'Far', due: '2099-01-02' },
        { text: 'Answer', waits_for: 'Kory' },
        { text: 'Did', due: '2020-01-01', done: true },
        'Plain',
      ],
    })

    openComment(book, card.id, 'Old wait', { date: '2020-01-01', time: null })

    const read = async (args: Json) =>
      ((await call('tracker_checks', args)).checks as Json[]).map((one) => [
        one['text'],
        'subtask_id' in one ? 'subtask' : 'comment',
        one['overdue'] ?? false,
      ])

    expect(await read({})).toEqual([
      ['Old wait', 'comment', true],
      ['Late', 'subtask', true],
      ['Far', 'subtask', false],
      ['Answer', 'subtask', false],
    ])
    expect(await read({ due_only: true })).toHaveLength(2)
  })

  it('tracker_convert: шаг - карточкой, карточка - шагом', async () => {
    const { call, refusal, make } = await toolsKit()
    const release = await make({ title: 'Release', subtasks: ['Build', 'Ship'] })
    const ship = release.subtasks[1]?.id

    // Новая карточка без описания не родится, и подзадача остаётся на месте (ADR 0298).
    expect(await refusal('tracker_convert', { subtask: ship })).toContain('needs a description')
    expect((await call('tracker_card', { card: '#1' })).subtasks).toHaveLength(2)

    const born = (await call('tracker_convert', { subtask: ship, description: WHY })) as Json & {
      id: string
    }

    expect(born).toMatchObject({ title: 'Ship', description: WHY })

    const back = (await call('tracker_convert', {
      card: born.id,
      into_card: '#1',
      text: 'Ship again',
    })) as { subtasks: Step[]; added: string[] }

    expect(back.subtasks.map((one) => one.text)).toEqual(['Build', 'Ship again'])
    expect(back.added).toHaveLength(1)
    expect(await refusal('tracker_card', { card: born.id })).toContain('no such card')
    expect(await refusal('tracker_convert', { card: '#1', into_card: '#1' })).toContain(
      'cannot become a subtask',
    )
    expect(await refusal('tracker_convert', {})).toContain('one of them')
  })
})
