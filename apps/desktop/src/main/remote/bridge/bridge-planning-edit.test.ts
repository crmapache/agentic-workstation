import { it, expect, describe, afterEach } from 'vitest'

import type { Connector } from '@shared/connectors'

import type { CalendarSourcesWire } from '@agentic-workstation/remote-protocol/planning-edit-wire-types'
import type { TrackerCardWire } from '@agentic-workstation/remote-protocol/planning-wire-types'

import { HOME, bridgeSetup, stopBridges } from '../__fixtures__/fake-bridge'
import { CONNECTORS } from '../__fixtures__/fake-extras'
import { RECENT_PATH, PROJECT_PATH } from '../__fixtures__/fake-ide'
import { cardOf, boardOf, fakePlanning } from '../__fixtures__/fake-planning'
import { projectKey } from './project-keys'

afterEach(stopBridges)

const KEY = projectKey(PROJECT_PATH)

const connectorOf = (over: Partial<Connector> & Pick<Connector, 'id' | 'kind'>): Connector => ({
  ...(CONNECTORS[0] as Connector),
  label: '',
  account: null,
  serverName: `${over.kind}-1`,
  ...over,
})

const editSetup = () => {
  const setup = bridgeSetup()
  const planning = fakePlanning()

  setup.ide.ports.planning = { sources: planning.sources }
  planning.boards.set(PROJECT_PATH, boardOf(PROJECT_PATH, [cardOf({ id: 'c-1' })]))

  return { ...setup, planning }
}

const dataOf = <T>(outcome: unknown): T => (outcome as { data: T }).data

describe('правка трекера с телефона (ADR 0259)', () => {
  it('карточка, перенос и комментарий - правками окна от имени человека', async () => {
    const { command, planning } = editSetup()
    const apply = (op: object) => command('tracker.apply', { projectKey: KEY, op })

    expect(
      await apply({ kind: 'card.create', groupId: 'g-1', fields: { title: 'Call Anna' } }),
    ).toMatchObject({ ok: true, data: { created: 'card-new', repeated: null } })
    await apply({ kind: 'card.update', cardId: 'c-1', fields: { done: true, priority: 2 } })
    await apply({ kind: 'card.move', cardId: 'c-1', groupId: 'g-2', beforeId: null })
    await apply({ kind: 'comment.add', cardId: 'c-1', text: 'Called, no answer' })

    expect(planning.ops).toEqual([
      { kind: 'card.create', groupId: 'g-1', beforeId: null, fields: { title: 'Call Anna' } },
      { kind: 'card.update', id: 'c-1', fields: { done: true, priority: 2 } },
      { kind: 'card.move', id: 'c-1', groupId: 'g-2', beforeId: null },
      { kind: 'comment.create', cardId: 'c-1', text: 'Called, no answer' },
    ])
  })

  it('подзадачи (ADR 0296): отметить, дописать и закрыть карточку вместе с оставшимися', async () => {
    const { command, planning } = editSetup()
    const apply = (op: object) => command('tracker.apply', { projectKey: KEY, op })

    await apply({ kind: 'subtask.mark', subtaskId: 's-1', done: true })
    await apply({ kind: 'subtask.add', cardId: 'c-1', text: ' Call back ' })
    await apply({ kind: 'card.update', cardId: 'c-1', fields: { done: true }, finish: true })

    expect(planning.ops).toEqual([
      { kind: 'subtask.update', id: 's-1', fields: { done: true } },
      { kind: 'subtask.create', cardId: 'c-1', items: [{ text: 'Call back' }] },
      { kind: 'card.update', id: 'c-1', fields: { done: true }, finish: true },
    ])
    expect(
      await apply({ kind: 'subtask.add', cardId: 'c-1', text: 'x'.repeat(201) }),
    ).toMatchObject({ ok: false })
  })

  it('доску правка не заводит; отказ доски - её кодом, повтор - новым сроком', async () => {
    const { command, planning } = editSetup()
    const recent = projectKey(RECENT_PATH)

    expect(
      await command('tracker.apply', {
        projectKey: recent,
        op: { kind: 'comment.add', cardId: 'c-1', text: 'hi' },
      }),
    ).toMatchObject({ ok: false, code: 'notFound' })
    expect(planning.ops).toEqual([])

    planning.outcomes.apply = { ok: false, code: 'locked' }
    expect(
      await command('tracker.apply', {
        projectKey: KEY,
        op: { kind: 'card.update', cardId: 'c-1', fields: { priority: 1 } },
      }),
    ).toMatchObject({ ok: false, code: 'refused', detail: 'locked' })

    planning.outcomes.apply = {
      ok: true,
      board: boardOf(PROJECT_PATH, []),
      created: null,
      removed: [],
      repeated: { cardId: 'c-1', due: { date: '2026-12-25', time: null }, undo: [] },
    }
    expect(
      await command('tracker.apply', {
        projectKey: KEY,
        op: { kind: 'card.update', cardId: 'c-1', fields: { done: true } },
      }),
    ).toMatchObject({ ok: true, data: { repeated: { date: '2026-12-25', time: null } } })
  })

  it('в очередь - карточку или колонку; отказ отправки - её словом', async () => {
    const { command, planning } = editSetup()
    const send = (source: object) =>
      command('tracker.send', {
        projectKey: KEY,
        source,
        target: { kind: 'new', worktree: false },
      })

    expect(await send({ kind: 'group', groupId: 'g-1' })).toMatchObject({
      ok: true,
      data: { queueId: 'q-new', sent: 1 },
    })
    expect(planning.sends).toEqual([
      { source: { kind: 'group', groupId: 'g-1' }, target: { kind: 'new', worktree: false } },
    ])

    planning.outcomes.send = { ok: false, code: 'noScenario', cardId: 'c-1' }
    expect(await send({ kind: 'card', cardId: 'c-1' })).toMatchObject({
      code: 'refused',
      detail: 'noScenario',
    })
  })

  it('карточка для правки: колонка, замок и какие тексты доехали ровно', async () => {
    const { command, planning } = editSetup()

    planning.boards.set(
      PROJECT_PATH,
      boardOf(PROJECT_PATH, [
        cardOf({ id: 'c-1', lock: 'run', description: `See ${HOME}/notes.md`, subtitle: 'plain' }),
      ]),
    )

    const card = dataOf<TrackerCardWire>(
      await command('tracker.card', { projectKey: KEY, cardId: 'c-1' }),
    )

    expect(card).toMatchObject({
      groupId: 'g-1',
      lock: 'run',
      description: 'See ~/notes.md',
      exact: { title: true, subtitle: true, description: false },
    })
  })
})

describe('источники календаря с телефона (ADR 0259)', () => {
  it('поля формы без полной ссылки ICS, выбор подключений и календари Google - из памяти', async () => {
    const { command, planning, ide } = editSetup()

    ide.ports.connectors = {
      list: () => [
        connectorOf({ id: 'g1', kind: 'calendar', account: 'max@x.io' }),
        connectorOf({ id: 'b1', kind: 'browser', label: 'Chrome' }),
        connectorOf({ id: 'cu', kind: 'computer' }),
        connectorOf({ id: 'gm', kind: 'gmail' }),
      ],
      reconnect: () => Promise.resolve(null),
    }
    planning.googleCalendars.set('g1', [{ id: 'primary', name: 'Max', primary: true }])

    const wire = dataOf<CalendarSourcesWire>(await command('calendar.sources', {}))

    expect(wire.sources.map((source) => [source.id, source.kind, source.urlMask])).toEqual([
      ['work', 'ai-browser', ''],
      ['hidden', 'ics', 'https://ics.example'],
    ])
    expect(wire.sources[0]).toMatchObject({ url: 'https://outlook.example/secret-page' })
    expect(wire.options).toEqual({
      google: [
        {
          connectorId: 'g1',
          label: 'max@x.io',
          calendars: [{ id: 'primary', name: 'Max', primary: true }],
        },
      ],
      browsers: [{ connectorId: 'b1', label: 'Chrome', profiles: [{ id: 'Max', label: 'Max' }] }],
      screens: [{ connectorId: 'cu', label: 'computer-1' }],
      signIns: [],
    })

    await command('calendar.sources', {})
    expect(planning.calls.filter((call) => call.startsWith('googleCalendars'))).toHaveLength(1)
  })

  it('форма - черновиком окна: ИИ и запасной путь прежние, негодное - отказ до сохранения', async () => {
    const { command, planning } = editSetup()
    const base = { name: 'Work 2', color: 3, visible: true, inOverlaps: false }

    planning.state.sources[0] = {
      ...(planning.state.sources[0] as Extract<
        (typeof planning.state.sources)[number],
        { kind: 'ai-browser' }
      >),
      ai: [{ provider: 'codex', model: '', effort: '' }],
      screen: { connectorId: 'cu', app: 'KVM' },
    }

    expect(
      await command('calendar.saveSource', {
        source: {
          ...base,
          id: 'work',
          kind: 'ai-browser',
          connectorId: 'b1',
          profile: 'Max',
          url: 'https://outlook.example/week',
          instructions: 'Week view',
          allowClicks: false,
          signIn: null,
          weeksAhead: 3,
        },
      }),
    ).toMatchObject({ ok: true })
    expect(planning.drafts[0]).toMatchObject({
      id: 'work',
      name: 'Work 2',
      url: 'https://outlook.example/week',
      ai: [{ provider: 'codex' }],
      screen: { connectorId: 'cu', app: 'KVM' },
    })

    expect(
      await command('calendar.saveSource', {
        source: { ...base, id: null, kind: 'ics', url: '' },
      }),
    ).toMatchObject({ ok: false, code: 'refused', detail: 'invalid' })
    expect(
      await command('calendar.saveSource', {
        source: { ...base, id: 'gone', kind: 'ics', url: '' },
      }),
    ).toMatchObject({ ok: false, code: 'notFound' })
    expect(planning.drafts).toHaveLength(1)
  })

  it('видимость, синк, удаление и накладка - только у того, что есть', async () => {
    const { command, planning } = editSetup()

    await command('calendar.patchSource', { sourceId: 'hidden', visible: true })
    await command('calendar.syncSource', { sourceId: 'work' })
    await command('calendar.removeSource', { sourceId: 'hidden' })
    await command('calendar.markOverlap', { key: 'a|b', seen: true })

    expect(await command('calendar.syncSource', { sourceId: 'nope' })).toMatchObject({
      code: 'notFound',
    })
    expect(planning.calls).toEqual([
      'patch hidden {"visible":true}',
      'syncOne work',
      'remove hidden',
      'markOverlap a|b true',
    ])
  })
})
