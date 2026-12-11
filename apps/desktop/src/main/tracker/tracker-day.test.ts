import { it, expect, describe, afterEach } from 'vitest'

import type { TrackerDue, TrackerBoard } from '@shared/tracker'

import { trackerKit } from './tracker-test-kit'

const kits: { service: { close: () => Promise<void> } }[] = []

afterEach(async () => {
  await Promise.all(kits.splice(0).map((kit) => kit.service.close()))
})

/** Неделя колонками по дням (ADR 0181): среда и пятница стоят за день, «Разное» - нет. */
const weekKit = async () => {
  const kit = await trackerKit()

  kits.push(kit)

  const projectId = await kit.make({ kind: 'project.create', title: 'Improving' })
  const flowId = await kit.make({ kind: 'flow.create', projectId, title: '7 Dec - 13 Dec' })
  const group = (title: string, day?: string) =>
    kit.make({ kind: 'group.create', flowId, title, ...(day ? { day } : {}) })
  const wednesday = await group('Среда, 9 декабря', '2026-12-09')
  const friday = await group('Пятница, 11 декабря', '2026-12-11')
  const misc = await group('Разное')
  const card = (
    groupId: string,
    title: string,
    extra: { due?: TrackerDue | null; followUpOf?: string } = {},
  ) =>
    kit.make({
      kind: 'card.create',
      groupId,
      ...(extra.followUpOf ? { followUpOf: extra.followUpOf } : {}),
      fields: { title, due: extra.due ?? null },
    })
  const toGroup = (id: string, groupId: string, beforeId: string | null = null) =>
    kit.apply({ kind: 'card.move', id, groupId, followUpOf: null, beforeId })
  const toChain = (id: string, followUpOf: string) =>
    kit.apply({ kind: 'card.move', id, groupId: '', followUpOf, beforeId: null })

  return { ...kit, flowId, wednesday, friday, misc, card, toGroup, toChain }
}

const day = (date: string, time: string | null = null): TrackerDue => ({ date, time })

/** Срок каждой карточки доски по заголовку. */
const dues = (board: TrackerBoard) =>
  Object.fromEntries(
    board.projects
      .flatMap((project) => project.flows)
      .flatMap((flow) => flow.groups)
      .flatMap((group) => group.tasks.flatMap((task) => [task, ...task.followUps]))
      .map((card) => [card.title, card.due]),
  )

describe('колонка за день (ADR 0181)', () => {
  it('день группы ставится, читается доской и снимается пустой строкой; не дата - отказ', async () => {
    const kit = await weekKit()
    const days = (board: TrackerBoard) =>
      board.projects[0]?.flows[0]?.groups.map((group) => group.day)

    expect(
      days(await kit.service.board({ rootPath: '/work/app', name: 'app', home: false })),
    ).toEqual(['2026-12-09', '2026-12-11', null])

    const { board } = await kit.apply({ kind: 'group.update', id: kit.friday, day: '' })

    expect(days(board)).toEqual(['2026-12-09', null, null])
    await expect(
      kit.apply({ kind: 'group.update', id: kit.misc, day: '2026-02-30' }),
    ).rejects.toThrow('отказ badDay')
    await expect(
      kit.apply({ kind: 'group.create', flowId: kit.flowId, title: 'X', day: '11 декабря' }),
    ).rejects.toThrow('отказ badDay')
  })

  it('задача из среды в пятницу: срок на пятницу со своим временем, продолжения - на столько же', async () => {
    const kit = await weekKit()
    const reply = await kit.card(kit.wednesday, 'Ответ Service Desk', {
      due: day('2026-12-09', '08:00'),
    })

    await kit.card(kit.wednesday, 'Проверить ответ', {
      due: day('2026-12-10', '17:45'),
      followUpOf: reply,
    })
    await kit.card(kit.wednesday, 'Когда-нибудь', { followUpOf: reply })

    const { board } = await kit.toGroup(reply, kit.friday)

    expect(dues(board)).toEqual({
      'Ответ Service Desk': day('2026-12-11', '08:00'),
      'Проверить ответ': day('2026-12-12', '17:45'),
      'Когда-нибудь': null,
    })
  })

  it('срок не совпадал с колонкой: карточка встаёт на день колонки, продолжения - на тот же сдвиг', async () => {
    const kit = await weekKit()
    const course = await kit.card(kit.wednesday, 'Курс', { due: day('2026-12-21') })

    await kit.card(kit.wednesday, 'EIP за курс', { due: day('2026-12-22'), followUpOf: course })

    const { board } = await kit.toGroup(course, kit.friday)

    expect(dues(board)).toEqual({ Курс: day('2026-12-11'), 'EIP за курс': day('2026-12-12') })
  })

  it('без срока: из колонки без дня - весь день колонки, продолжения не трогаются', async () => {
    const kit = await weekKit()
    const loose = await kit.card(kit.misc, 'Без срока')

    await kit.card(kit.misc, 'Потом', { due: day('2026-12-20'), followUpOf: loose })

    const { board } = await kit.toGroup(loose, kit.friday)

    expect(dues(board)).toEqual({ 'Без срока': day('2026-12-11'), Потом: day('2026-12-20') })
  })

  it('без срока из колонки за день: сдвиг продолжений считается от её дня', async () => {
    const kit = await weekKit()
    const loose = await kit.card(kit.wednesday, 'Без срока')

    await kit.card(kit.wednesday, 'Потом', { due: day('2026-12-10'), followUpOf: loose })

    const { board } = await kit.toGroup(loose, kit.friday)

    expect(dues(board)).toEqual({ 'Без срока': day('2026-12-11'), Потом: day('2026-12-12') })
  })

  it('внутри колонки и в колонку без дня срок не меняется', async () => {
    const kit = await weekKit()
    const first = await kit.card(kit.friday, 'Первая', { due: day('2026-12-09') })
    const second = await kit.card(kit.friday, 'Вторая', { due: day('2026-12-15') })

    expect(dues((await kit.toGroup(second, kit.friday, first)).board)).toEqual({
      Первая: day('2026-12-09'),
      Вторая: day('2026-12-15'),
    })
    expect(dues((await kit.toGroup(first, kit.misc)).board)).toMatchObject({
      Первая: day('2026-12-09'),
    })
  })

  it('продолжение в цепочку задачи другой колонки встаёт на её день', async () => {
    const kit = await weekKit()
    const answer = await kit.card(kit.wednesday, 'Ответ банку', { due: day('2026-12-09') })
    const reaction = await kit.card(kit.wednesday, 'Реакция банка', {
      due: day('2026-12-10', '10:00'),
      followUpOf: answer,
    })
    const meeting = await kit.card(kit.friday, 'Встреча', { due: day('2026-12-11', '08:00') })

    expect(dues((await kit.toChain(reaction, meeting)).board)).toMatchObject({
      'Ответ банку': day('2026-12-09'),
      'Реакция банка': day('2026-12-11', '10:00'),
    })
  })

  it('задача уходит в чужую цепочку другой колонки вместе с продолжениями и их сдвигом', async () => {
    const kit = await weekKit()
    const task = await kit.card(kit.wednesday, 'Черновик', { due: day('2026-12-09') })

    await kit.card(kit.wednesday, 'Ревью черновика', { due: day('2026-12-10'), followUpOf: task })

    const meeting = await kit.card(kit.friday, 'Встреча', { due: day('2026-12-11') })

    expect(dues((await kit.toChain(task, meeting)).board)).toEqual({
      Встреча: day('2026-12-11'),
      Черновик: day('2026-12-11'),
      'Ревью черновика': day('2026-12-12'),
    })
  })

  it('закрытая карточка (выполнена сценарием, ADR 0110) едет без смены срока, продолжения - тоже', async () => {
    const kit = await weekKit()
    const done = await kit.card(kit.wednesday, 'Сделано сценарием', { due: day('2026-12-09') })

    await kit.card(kit.wednesday, 'Проверка', { due: day('2026-12-10'), followUpOf: done })
    kit.book.write(done, { done: true, doneByRun: true })

    expect(dues((await kit.toGroup(done, kit.friday)).board)).toEqual({
      'Сделано сценарием': day('2026-12-09'),
      Проверка: day('2026-12-10'),
    })
  })

  it('правило, скрытое без срока, не оживает с днём колонки', async () => {
    const kit = await weekKit()
    const loose = await kit.card(kit.misc, 'Без срока')

    kit.book.write(loose, {
      repeat: { every: 1, unit: 'week', weekdays: [3], start: '2026-12-02', fromDone: false },
    })

    const { board } = await kit.toGroup(loose, kit.friday)
    const moved = board.projects[0]?.flows[0]?.groups[1]?.tasks[0]

    expect(moved?.due).toEqual(day('2026-12-11'))
    expect(moved?.repeat).toBeNull()
  })
})
