import { it, expect, describe, afterEach } from 'vitest'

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
