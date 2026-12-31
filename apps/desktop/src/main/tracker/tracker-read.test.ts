import { it, expect, describe, afterEach } from 'vitest'

import { dayGroupId } from '@shared/tracker-days'

import { PLACE, trackerKit } from './tracker-test-kit'

const kits: { service: { close: () => Promise<void> } }[] = []

afterEach(async () => {
  await Promise.all(kits.splice(0).map((kit) => kit.service.close()))
})

const settle = () => new Promise((resolve) => setTimeout(resolve, 60))

describe('доска для чтения со стороны (телефон, ADR 0232)', () => {
  it('у проекта без доски - null, и доска ему не заводится', async () => {
    const kit = await trackerKit({ remote: 'github.com/me/app' })

    kits.push(kit)

    expect(await kit.service.boardIfAny(PLACE)).toBeNull()
    expect(kit.book.records()).toEqual([])
    expect(kit.book.binding(PLACE.rootPath)).toBeNull()
  })

  it('доска есть - та же, что у окна, и у клона того же origin без привязки', async () => {
    const kit = await trackerKit({ remote: 'github.com/me/app' })

    kits.push(kit)

    const listId = await kit.make({
      kind: 'list.create',
      title: 'Work',
      template: 'board',
      columns: [],
    })
    const clone = { rootPath: '/elsewhere/app', name: 'app', home: false }

    expect((await kit.service.boardIfAny(PLACE))?.lists.map((one) => one.id)).toEqual([listId])
    expect((await kit.service.boardIfAny(clone))?.lists.map((one) => one.id)).toEqual([listId])
    expect(kit.book.binding(clone.rootPath)).toBeNull()
  })

  it('номера карточек для чата: с листом и заголовком, без архива и удалённых, доску не заводят', async () => {
    const kit = await trackerKit({ remote: 'github.com/me/app' })

    kits.push(kit)

    expect(await kit.service.cardNumbers(PLACE)).toEqual([])
    expect(kit.book.records()).toEqual([])

    const work = await kit.make({ kind: 'list.create', title: 'Work', template: 'week' })
    const old = await kit.make({ kind: 'list.create', title: 'Old', template: 'week' })
    const cardIn = (listId: string, title: string) =>
      kit.make({ kind: 'card.create', groupId: dayGroupId(listId, null), fields: { title } })
    const kept = await cardIn(work, 'Ship it')
    const removed = await cardIn(work, 'Not needed')

    await cardIn(old, 'From the archive')
    await kit.service.apply(PLACE, { kind: 'card.delete', id: removed })
    await kit.service.apply(PLACE, { kind: 'list.archive', id: old })

    expect(await kit.service.cardNumbers(PLACE)).toEqual([
      { number: 1, id: kept, title: 'Ship it', listId: work },
    ])
  })

  it('версия растёт с каждой переменой, и с перерисовкой от очереди тоже', async () => {
    const kit = await trackerKit()

    kits.push(kit)

    const before = kit.service.revision

    await kit.make({ kind: 'list.create', title: 'Work', template: 'board', columns: [] })
    await settle()

    const afterEdit = kit.service.revision

    expect(afterEdit).toBeGreaterThan(before)

    kit.service.refresh()
    await settle()

    expect(kit.service.revision).toBeGreaterThan(afterEdit)
  })
})

describe('карточка и группа по адресу из чата (ADR 0317)', () => {
  it('карточка - с листом и номером, день и колонка - с именем листа, доску не заводит', async () => {
    const kit = await trackerKit()

    kits.push(kit)

    const week = await kit.make({ kind: 'list.create', title: 'Work', template: 'week' })
    const board = await kit.make({
      kind: 'list.create',
      title: 'Ideas',
      template: 'board',
      columns: [{ title: 'To do' }],
    })
    const day = dayGroupId(week, null)
    const card = await kit.make({
      kind: 'card.create',
      groupId: day,
      fields: { title: 'Ship it' },
    })
    const column = (await kit.service.board(PLACE)).lists.find(({ id }) => id === board)?.groups[0]
    const paths = [PLACE.rootPath]

    expect(kit.service.spot(card)).toEqual({
      spot: { id: card, title: '#1 Ship it', listId: week },
      paths,
    })
    expect(kit.service.spot(day)).toEqual({
      spot: { id: day, title: 'Work · No date', listId: week },
      paths,
    })
    expect(kit.service.spot(week)?.spot).toEqual({ id: week, title: 'Work', listId: week })
    expect(kit.service.spot(column?.id ?? '')?.spot).toEqual({
      id: column?.id,
      title: 'Ideas · To do',
      listId: board,
    })
  })

  it('удалённую, с листа в архиве и неизвестную показывать негде', async () => {
    const kit = await trackerKit()

    kits.push(kit)

    const list = await kit.make({ kind: 'list.create', title: 'Work', template: 'week' })
    const cardIn = (title: string) =>
      kit.make({ kind: 'card.create', groupId: dayGroupId(list, null), fields: { title } })
    const removed = await cardIn('Not needed')
    const kept = await cardIn('Ship it')

    await kit.service.apply(PLACE, { kind: 'card.delete', id: removed })
    expect(kit.service.spot(removed)).toBeNull()
    expect(kit.service.spot('nope')).toBeNull()
    expect(kit.service.spot(kept)).not.toBeNull()

    await kit.service.apply(PLACE, { kind: 'list.archive', id: list })
    expect(kit.service.spot(kept)).toBeNull()
    expect(kit.service.spot(dayGroupId(list, null))).toBeNull()
  })
})
