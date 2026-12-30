import { it, expect, describe } from 'vitest'

import { SelfReload } from './self-reload'

const setup = (tried: string | null = null) => {
  const world = { isBusy: false, tried, reloads: [] as string[] }
  const reload = new SelfReload({
    own: 'old',
    isBusy: () => world.isBusy,
    tried: () => Promise.resolve(world.tried),
    reload: (build) => {
      world.tried = build
      world.reloads.push(build)

      return Promise.resolve()
    },
  })

  return { world, reload }
}

describe('перезагрузка на новую сборку', () => {
  it('агент не работает - сразу и один раз', async () => {
    const { world, reload } = setup()

    await reload.offer('new')
    await reload.check()
    expect(world.reloads).toEqual(['new'])
  })

  it('агент работает - ждёт, пока он закончит', async () => {
    const { world, reload } = setup()

    world.isBusy = true
    await reload.offer('new')
    await reload.check()
    expect(world.reloads).toEqual([])

    world.isBusy = false
    await reload.check()
    expect(world.reloads).toEqual(['new'])
  })

  it('вторая IDE сборки не знает - названная первой не забывается', async () => {
    const { world, reload } = setup()

    world.isBusy = true
    await reload.offer('new')
    await reload.offer(null)
    world.isBusy = false
    await reload.check()
    expect(world.reloads).toEqual(['new'])
  })

  it('своя сборка, уже пробованная или никакой - не перезагружается', async () => {
    const { world, reload } = setup('new')

    await reload.check()
    await reload.offer('old')
    await reload.offer('new')
    expect(world.reloads).toEqual([])
  })
})
