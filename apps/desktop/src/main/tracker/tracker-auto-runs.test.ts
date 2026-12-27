import { it, expect, describe, afterEach } from 'vitest'

import type { TrackerDue, TrackerRepeat, TrackerSendRequest } from '@shared/tracker'

import { TrackerAutoRuns } from './tracker-auto-runs'
import { TrackerRuns } from './tracker-runs'
import { scenario, scenariosFake } from './tracker-scenarios-fake'
import { PLACE, trackerKit } from './tracker-test-kit'

const closers: (() => Promise<void>)[] = []

afterEach(async () => {
  await Promise.all(closers.splice(0).map((close) => close()))
})

/** Местное время: 16 ноября 2026 - понедельник. */
const at = (date: string, clock: string) => {
  const [year, month, day] = date.split('-').map(Number)
  const [hours, minutes] = clock.split(':').map(Number)

  return new Date(year ?? 0, (month ?? 1) - 1, day ?? 1, hours, minutes).getTime()
}

const MONDAYS: TrackerRepeat = { every: 1, unit: 'week', weekdays: [1], start: '', fromDone: false }

const setup = async (options: { waitForSync?: boolean; shelf?: string[] } = {}) => {
  const clock = { now: at('2026-11-16', '08:00') }
  const kit = await trackerKit({ now: () => clock.now, waitForSync: options.waitForSync === true })
  const shelf = (options.shelf ?? ['fix']).map((id) => scenario(id, ['task']))
  const fake = scenariosFake(shelf)
  const runs = new TrackerRuns(kit.service, fake.port, () => clock.now)
  const autoRuns = new TrackerAutoRuns(kit.service, runs, () => clock.now)
  const listId = await kit.make({ kind: 'list.create', title: 'P', template: 'board', columns: [] })
  const groupId = await kit.make({ kind: 'group.create', listId, title: 'G' })
  const card = (due: TrackerDue, extra: { repeat?: TrackerRepeat; scenarioId?: string } = {}) =>
    kit.make({
      kind: 'card.create',
      groupId,
      fields: {
        title: 'Обновить зависимости',
        due,
        autoRun: true,
        scenario: {
          scenarioId: extra.scenarioId ?? 'fix',
          scope: 'project',
          provider: null,
          inputs: {},
        },
        ...(extra.repeat ? { repeat: extra.repeat } : {}),
      },
    })
  /** Карточка со сценарием, где бы она ни стояла: заблокированная уходит под доступные. */
  const task = async () =>
    (await kit.service.board(PLACE)).lists[0]?.groups[0]?.tasks.find(
      (one) => one.title === 'Обновить зависимости',
    )

  closers.push(async () => {
    await autoRuns.stop()
    await kit.service.close()
  })

  return { ...kit, ...fake, shelf, clock, runs, autoRuns, card, task, listId }
}

describe('запуск в срок', () => {
  it('ждущая в срок не уходит, а дожидается своих и уходит сама (ADR 0230)', async () => {
    const kit = await setup()
    const id = await kit.card({ date: '2026-11-16', time: '09:00' })
    const groupId = (await kit.service.board(PLACE)).lists[0]?.groups[0]?.id ?? ''
    const review = await kit.make({ kind: 'card.create', groupId, fields: { title: 'Ревью' } })

    await kit.apply({ kind: 'card.update', id, fields: { blockedBy: [review] } })
    kit.clock.now = at('2026-11-16', '09:00')
    await kit.autoRuns.tick()

    expect(kit.started).toHaveLength(0)
    expect((await kit.task())?.autoRunFailure).toBe('blocked')

    await kit.apply({ kind: 'card.update', id: review, fields: { done: true } })
    kit.clock.now = at('2026-11-16', '11:00')
    await kit.autoRuns.tick()

    expect(kit.started).toHaveLength(1)
    expect((await kit.task())?.autoRunFailure).toBeNull()
  })

  it('ждущую, которую руками поставили в очередь за той, кого она ждёт, срок не трогает', async () => {
    const kit = await setup()
    const id = await kit.card({ date: '2026-11-16', time: '09:00' })
    const groupId = (await kit.service.board(PLACE)).lists[0]?.groups[0]?.id ?? ''
    const build = await kit.make({
      kind: 'card.create',
      groupId,
      fields: {
        title: 'Сборка',
        scenario: { scenarioId: 'fix', scope: 'project', provider: null, inputs: {} },
      },
    })
    const send = (cardId: string, target: TrackerSendRequest['target']) =>
      kit.runs.send(PLACE, { source: { kind: 'card', cardId }, target })

    await kit.apply({ kind: 'card.update', id, fields: { blockedBy: [build] } })

    const sent = await send(build, { kind: 'new', worktree: false })

    await send(id, { kind: 'queue', queueId: sent.ok ? sent.queueId : '' })
    kit.clock.now = at('2026-11-16', '09:00')
    await kit.autoRuns.tick()

    expect(kit.started).toHaveLength(2)
    expect(await kit.task()).toMatchObject({ blocked: true, autoRunFailure: null })
  })

  it('в срок уходит в очередь один раз, до срока - нет', async () => {
    const kit = await setup()

    await kit.card({ date: '2026-11-16', time: '09:00' })
    await kit.autoRuns.tick()
    expect(kit.started).toHaveLength(0)

    kit.clock.now = at('2026-11-16', '09:00')
    await kit.autoRuns.tick()
    await kit.autoRuns.tick()

    expect(kit.started).toHaveLength(1)
    expect(kit.started[0]?.projectPath).toBe(PLACE.rootPath)
    expect(kit.started[0]?.target).toEqual({ kind: 'new', worktree: false })
    expect((await kit.task())?.run?.state).toBe('waiting')
  })

  it('повторяющаяся: успех сдвигает срок, следующий срок - новый запуск', async () => {
    const kit = await setup()

    await kit.card({ date: '2026-11-16', time: null }, { repeat: MONDAYS })
    await kit.autoRuns.tick()

    const item = kit.queues[0]?.items[0]

    if (item) item.state = 'done'
    kit.runs.queuesChanged()
    expect((await kit.task())?.due).toEqual({ date: '2026-11-23', time: null })

    await kit.autoRuns.tick()
    expect(kit.started).toHaveLength(1)

    kit.clock.now = at('2026-11-23', '00:00')
    await kit.autoRuns.tick()
    expect(kit.started).toHaveLength(2)
  })

  it('IDE была закрыта несколько ежедневных сроков - наверстывается одним прогоном', async () => {
    const kit = await setup()
    const daily: TrackerRepeat = { every: 1, unit: 'day', weekdays: [], start: '', fromDone: false }

    await kit.card({ date: '2026-11-21', time: null }, { repeat: daily })
    kit.clock.now = at('2026-11-23', '08:00')
    await kit.autoRuns.tick()

    const item = kit.queues[0]?.items[0]

    if (item) item.state = 'done'
    kit.clock.now = at('2026-11-23', '08:30')
    kit.runs.queuesChanged()

    // Сегодняшний круг прогон закрыл тоже: следующий - завтра, а не ещё один сегодня.
    expect((await kit.task())?.due?.date).toBe('2026-11-24')
    await kit.autoRuns.tick()
    expect(kit.started).toHaveLength(1)
  })

  it('отмеченная руками за время прогона второй раз не сдвигается', async () => {
    const kit = await setup()
    const id = await kit.card({ date: '2026-11-16', time: '09:00' }, { repeat: MONDAYS })

    kit.clock.now = at('2026-11-16', '09:00')
    await kit.autoRuns.tick()
    kit.clock.now = at('2026-11-16', '09:10')
    await kit.apply({ kind: 'card.update', id, fields: { done: true } })

    const item = kit.queues[0]?.items[0]

    if (item) item.state = 'done'
    kit.runs.queuesChanged()

    expect((await kit.task())?.due?.date).toBe('2026-11-23')
  })

  it('отказ отправки виден на карточке и сам не повторяется; новый срок пробует снова', async () => {
    const kit = await setup({ shelf: [] })
    const id = await kit.card({ date: '2026-11-15', time: null })

    await kit.autoRuns.tick()
    await kit.autoRuns.tick()
    expect((await kit.task())?.autoRunFailure).toBe('scenarioGone')
    // Второй такт на тот же срок отправку даже не пробует.
    expect(kit.fetched).toEqual(['fix'])

    kit.shelf.push(scenario('fix', ['task']))
    await kit.apply({
      kind: 'card.update',
      id,
      fields: { due: { date: '2026-11-16', time: null } },
    })
    await kit.autoRuns.tick()

    expect(kit.started).toHaveLength(1)
    expect((await kit.task())?.autoRunFailure).toBeNull()
  })

  it('копия устарела (сон, обрыв связи) - ждёт захода, начатого после этого', async () => {
    const kit = await setup()

    await kit.card({ date: '2026-11-10', time: null })
    kit.service.markStale()
    await kit.autoRuns.tick()
    // Заход, начатый до сна, свежим не считается.
    kit.service.markSynced(kit.clock.now - 1)
    await kit.autoRuns.tick()
    expect(kit.started).toHaveLength(0)

    kit.service.markSynced(kit.clock.now)
    await kit.autoRuns.tick()
    expect(kit.started).toHaveLength(1)
  })

  it('до сверки с облаком часы стоят', async () => {
    const kit = await setup({ waitForSync: true })

    await kit.card({ date: '2026-11-10', time: null })
    await kit.autoRuns.tick()
    expect(kit.started).toHaveLength(0)

    kit.service.markSynced()
    await kit.autoRuns.tick()
    expect(kit.started).toHaveLength(1)
  })

  it('отправленную руками второй раз не шлёт; выключенный и архивный не уходят', async () => {
    const kit = await setup()
    const id = await kit.card({ date: '2026-11-16', time: '07:00' })

    await kit.runs.send(PLACE, {
      source: { kind: 'card', cardId: id },
      target: { kind: 'new', worktree: true },
    })
    await kit.autoRuns.tick()
    expect(kit.started).toHaveLength(1)

    // Прогон остановили: карточка больше не в очереди и снова правится (ADR 0110), так что
    // дальше её держат только выключенный запуск и архив.
    const item = kit.queues[0]?.items[0]

    if (item) item.state = 'stopped'
    kit.runs.queuesChanged()

    await kit.apply({
      kind: 'card.update',
      id,
      fields: { due: { date: '2026-11-16', time: '07:30' }, autoRun: false },
    })
    await kit.autoRuns.tick()
    expect([kit.started.length, (await kit.task())?.autoRun]).toEqual([1, false])

    await kit.apply({ kind: 'card.update', id, fields: { autoRun: true } })
    await kit.apply({ kind: 'list.archive', id: kit.listId })
    await kit.autoRuns.tick()
    expect(kit.started).toHaveLength(1)
  })

  it('отвязка сценария выключает запуск в срок', async () => {
    const kit = await setup()
    const id = await kit.card({ date: '2026-11-20', time: null })

    await kit.apply({ kind: 'card.update', id, fields: { scenario: null } })

    expect(kit.book.autoRuns()[id]).toBeUndefined()
  })

  it('отметка живёт только в книге этого компьютера, а не в записи для облака', async () => {
    const kit = await setup()
    const id = await kit.card({ date: '2026-11-20', time: null })

    expect(kit.book.get(id)?.fields.autoRun).toBeUndefined()
    expect(kit.book.autoRuns()[id]).toEqual({
      projectPath: PLACE.rootPath,
      firedFor: null,
      failure: null,
    })
  })
})
