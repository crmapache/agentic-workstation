import { it, expect } from 'vitest'

import { areaInside } from './window-shot'

it('снимок не выходит за окно, а чужие числа и точка в углу его не делают', () => {
  const window = [1000, 800] as const

  expect(areaInside({ x: 10.4, y: 20.6, width: 100.2, height: 50 }, window)).toEqual({
    x: 10,
    y: 20,
    width: 101,
    height: 51,
  })
  expect(areaInside({ x: -50, y: 700, width: 200, height: 400 }, window)).toEqual({
    x: 0,
    y: 700,
    width: 150,
    height: 100,
  })
  expect(areaInside({ x: 995, y: 0, width: 50, height: 50 }, window)).toBeNull()
  expect(areaInside({ x: NaN, y: 0, width: 50, height: 50 }, window)).toBeNull()
})
