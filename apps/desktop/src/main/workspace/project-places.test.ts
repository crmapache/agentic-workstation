import { it, expect, describe } from 'vitest'

import { HOME_PLACE, placeKeyOf, ProjectPlaces } from './project-places'

describe('project places', () => {
  it('knows a project by origin, Home by its mark, a folder without git by its name', () => {
    expect(placeKeyOf('github.com/me/app', false, '/a/App')).toBe('remote:github.com/me/app')
    expect(placeKeyOf(null, false, '/a/My-App')).toBe('folder:my-app')
    expect(placeKeyOf('github.com/me/app', true, '/home')).toBe(HOME_PLACE)
  })

  it('asks git for origin once a minute, not on every call', async () => {
    let now = 0
    let asked = 0
    const places = new ProjectPlaces(
      () => '/home',
      () => now,
      () => {
        asked += 1

        return Promise.resolve('github.com/me/app')
      },
    )

    await places.keyOf('/work/app')
    await places.keyOf('/work/app')
    now = 61_000
    await places.keyOf('/work/app')

    expect(asked).toBe(2)
    expect(await places.keyOf('/home')).toBe(HOME_PLACE)
  })
})
