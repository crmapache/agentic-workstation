import { it, expect, describe, afterEach } from 'vitest'

import type { TrackerOp } from '@shared/tracker'

import { scenario } from './tracker-scenarios-fake'
import { PLACE, runsKit } from './tracker-test-kit'

const closers: (() => Promise<void>)[] = []

afterEach(async () => {
  await Promise.all(closers.splice(0).map((close) => close()))
})

/** Карточка A со сценарием, отправленная в новую очередь: её элемент правит проверка. */
const sentCard = async () => {
  const kit = await runsKit([scenario('fix', ['task'])])

  closers.push(() => kit.service.close())

  const id = await kit.card('A', {})

  await kit.runs.send(PLACE, {
    source: { kind: 'card', cardId: id },
    target: { kind: 'new', worktree: false },
  })

  const item = kit.queues[0]?.items[0]

  if (!item) throw new Error('нет элемента')

  const cardNow = async () => {
    const board = await kit.service.board(PLACE)
    const cards = board.lists.flatMap((list) => list.groups.flatMap((group) => group.tasks))

    return cards.find((card) => card.id === id)
  }
  const tryOp = async (op: TrackerOp) => {
    const outcome = await kit.service.apply(PLACE, op)

    return outcome.ok ? 'ok' : outcome.code
  }
  const update = (fields: Extract<TrackerOp, { kind: 'card.update' }>['fields']) =>
    tryOp({ kind: 'card.update', id, fields })

  return { ...kit, id, item, cardNow, tryOp, update }
}

describe('карточка со сценарием в работе', () => {
  it('в очереди, у очереди на человеке и в прогоне правятся только текст и отметки', async () => {
    const kit = await sentCard()

    expect((await kit.cardNow())?.lock).toBe('run')
    expect(await kit.update({ priority: 1 })).toBe('locked')
    expect(await kit.update({ due: { date: '2026-11-30', time: null } })).toBe('locked')
    expect(await kit.update({ scenario: null })).toBe('locked')
    expect(await kit.update({ autoRun: true })).toBe('locked')
    expect(await kit.update({ title: 'B', subtitle: 'под', description: 'заметка' })).toBe('ok')
    // «В работе» поля сценария не трогает (ADR 0158).
    expect(await kit.update({ doing: true })).toBe('ok')
    expect((await kit.cardNow())?.doing).toBe(true)
    // Поле с прежним значением - не правка: модель может прислать его вместе с описанием.
    expect(await kit.update({ priority: 4, description: 'ещё заметка' })).toBe('ok')

    kit.item.refusal = 'noCli'
    kit.runs.queuesChanged()
    expect((await kit.cardNow())?.run?.state).toBe('refused')
    expect(await kit.update({ title: 'C' })).toBe('ok')
    expect(await kit.update({ priority: 2 })).toBe('locked')

    kit.item.refusal = null
    kit.item.state = 'running'
    kit.runs.queuesChanged()
    expect((await kit.cardNow())?.lock).toBe('run')
    expect(await kit.update({ subtitle: 'D' })).toBe('ok')
    expect(await kit.update({ priority: 2 })).toBe('locked')
    expect((await kit.cardNow())?.title).toBe('C')
  })

  it('подзадачи закрытой карточки правит и сам прогон; с неотмеченной она после прогона открыта (ADR 0296)', async () => {
    const kit = await sentCard()
    const add = (text: string) =>
      kit.tryOp({ kind: 'subtask.create', cardId: kit.id, items: [{ text }] })

    expect(await add('Build')).toBe('ok')
    expect(await add('Ship')).toBe('ok')
    await kit.runs.texts.follow()
    // Ждущий прогон берёт карточку с подзадачами и их id: отмечать их будет он.
    expect(kit.item.inputs.task).toContain('Subtasks (0 of 2 done')

    const [build, ship] = (await kit.cardNow())?.subtasks ?? []

    kit.item.state = 'running'
    kit.runs.queuesChanged()
    expect(await kit.tryOp({ kind: 'subtask.update', id: build!.id, fields: { done: true } })).toBe(
      'ok',
    )

    kit.item.state = 'done'
    kit.runs.queuesChanged()
    expect(await kit.cardNow()).toMatchObject({ done: false, lock: null, run: { state: 'done' } })
    expect(await kit.tryOp({ kind: 'subtask.update', id: ship!.id, fields: { done: true } })).toBe(
      'ok',
    )
    expect(await kit.update({ done: true })).toBe('ok')
  })

  it('текст ждущей карточки доезжает до её элемента очереди, начатый прогон его не берёт', async () => {
    const kit = await sentCard()

    expect(kit.item.inputs).toEqual({ task: 'A\n\nabout A' })

    await kit.update({ title: 'B', subtitle: 'под', description: 'новое' })
    await kit.runs.texts.follow()
    expect(kit.item.inputs).toEqual({ task: 'B\nпод\n\nновое' })

    // Очередь отказала и ждёт человека - элемент всё ещё ждёт и берёт текст.
    kit.item.refusal = 'noCli'
    kit.runs.queuesChanged()
    await kit.update({ title: 'C' })
    await kit.runs.texts.follow()
    expect(kit.item.inputs).toEqual({ task: 'C\nпод\n\nновое' })

    kit.item.refusal = null
    kit.item.state = 'running'
    kit.runs.queuesChanged()
    await kit.update({ title: 'D' })
    await kit.runs.texts.follow()
    expect(kit.item.inputs).toEqual({ task: 'C\nпод\n\nновое' })
    expect(kit.retexts).toHaveLength(2)
  })

  it('ждущая пометка берёт новый заголовок карточки; правка без нового текста сценарий не читает', async () => {
    const kit = await runsKit([scenario('fix', ['task'])])

    closers.push(() => kit.service.close())

    const note = await kit.card('О колонке', null)
    const bound = await kit.card('B', {})

    await kit.runs.send(PLACE, {
      source: { kind: 'group', groupId: kit.groupId },
      target: { kind: 'new', worktree: false },
    })
    await kit.runs.texts.follow()

    const [noteItem] = kit.queues[0]?.items ?? []
    const reads = kit.fetched.length

    await kit.apply({ kind: 'card.update', id: note, fields: { title: 'Про колонку' } })
    await kit.apply({ kind: 'card.update', id: bound, fields: { doing: true } })
    await kit.runs.texts.follow()

    expect(noteItem?.scenarioName).toBe('Про колонку')
    expect(kit.retexts).toEqual([{ itemId: noteItem?.id, title: 'Про колонку' }])
    expect(kit.fetched).toHaveLength(reads)
  })

  it('упавший или остановленный прогон открывает карточку', async () => {
    const kit = await sentCard()

    kit.item.state = 'failed'
    kit.runs.queuesChanged()
    expect((await kit.cardNow())?.lock).toBeNull()
    expect(await kit.update({ title: 'B' })).toBe('ok')

    kit.item.state = 'stopped'
    kit.runs.queuesChanged()
    expect(await kit.update({ title: 'C' })).toBe('ok')
  })

  it('выполненная сценарием закрыта и после закрытия очереди; снятая «сделано» открывает её той же правкой', async () => {
    const kit = await sentCard()

    kit.item.state = 'done'
    kit.runs.queuesChanged()
    expect(await kit.cardNow()).toMatchObject({ done: true, lock: 'done' })

    // Очередь закрыли и убрали: связь с элементом пропала, отметка записи - нет.
    kit.queues.splice(0)
    kit.runs.queuesChanged()
    expect(await kit.cardNow()).toMatchObject({ run: { state: 'gone' }, lock: 'done' })
    expect(await kit.update({ priority: 1 })).toBe('locked')
    expect(await kit.update({ title: 'B', description: 'итог' })).toBe('ok')

    expect(await kit.update({ done: false, priority: 1 })).toBe('ok')
    expect(await kit.cardNow()).toMatchObject({ done: false, title: 'B', priority: 1, lock: null })

    // Отмеченная снова руками - сделана человеком, а не сценарием: открыта.
    expect(await kit.update({ done: true })).toBe('ok')
    expect((await kit.cardNow())?.lock).toBeNull()
  })

  it('выполненную сценарием «в работе» открывает так же, как снятая «сделано»', async () => {
    const kit = await sentCard()

    kit.item.state = 'done'
    kit.runs.queuesChanged()
    expect(await kit.update({ doing: true, priority: 1 })).toBe('ok')
    expect(await kit.cardNow()).toMatchObject({ doing: true, done: false, priority: 1, lock: null })
  })

  it('отмеченная руками карточка со сценарием и карточка-пометка не закрыты', async () => {
    const kit = await runsKit([scenario('fix', ['task'])])

    closers.push(() => kit.service.close())

    const byHand = await kit.card('Руками', {}, { done: true })
    const note = await kit.card('О колонке', null)

    await kit.card('B', {})
    await kit.runs.send(PLACE, {
      source: { kind: 'group', groupId: kit.groupId },
      target: { kind: 'new', worktree: false },
    })

    const tasks = (await kit.service.board(PLACE)).lists[0]?.groups[0]?.tasks ?? []

    expect(tasks.map((task) => [task.id, task.lock])).toEqual([
      [note, null],
      [expect.any(String), 'run'],
      [byHand, null],
    ])
  })

  it('повторяющаяся, отмеченная руками во время прогона, уже в следующем круге, и «Undo» её возвращает', async () => {
    // Часы - до следующего срока: отметка руками считает круг от сегодня, и с настоящими часами
    // тест сломался бы в день, когда срок наступил.
    const kit = await runsKit([scenario('fix', ['task'])], () =>
      new Date('2026-11-18T12:00:00').getTime(),
    )

    closers.push(() => kit.service.close())

    const id = await kit.card('A', {})

    await kit.apply({
      kind: 'card.update',
      id,
      fields: {
        due: { date: '2026-11-16', time: '09:00' },
        repeat: { every: 1, unit: 'week', weekdays: [1], start: '', fromDone: false },
      },
    })
    await kit.runs.send(PLACE, {
      source: { kind: 'card', cardId: id },
      target: { kind: 'new', worktree: false },
    })

    const lockOf = async () => (await kit.service.board(PLACE)).lists[0]?.groups[0]?.tasks[0]?.lock

    expect(await lockOf()).toBe('run')

    const { repeated } = await kit.apply({ kind: 'card.update', id, fields: { done: true } })

    expect(repeated?.due.date).toBe('2026-11-23')
    expect(await lockOf()).toBeNull()

    for (const op of repeated?.undo ?? []) await kit.apply(op)

    expect(await lockOf()).toBe('run')
  })
})
