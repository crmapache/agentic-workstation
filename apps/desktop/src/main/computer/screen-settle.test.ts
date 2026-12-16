import { it, expect, describe } from 'vitest'

import { waitPlan, SettleWatch, AFTER_ACTION, changedCells } from './screen-settle'
import type { Frame } from './screen-settle'

/** Кадр 240x240 (10x10 клеток по 24 px), закрашенный по клеткам: painted - номера белых клеток. */
const frame = (painted: number[] = []): Frame => {
  const width = 240
  const height = 240
  const bitmap = Buffer.alloc(width * height * 4)
  const white = new Set(painted)

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const cell = Math.floor(y / 24) * 10 + Math.floor(x / 24)

      if (white.has(cell)) bitmap.fill(255, (y * width + x) * 4, (y * width + x) * 4 + 4)
    }
  }

  return { bitmap, width, height }
}

/** Прогнать кадры через наблюдение: [момент, кадр]; ответ - на каком кадре и чем кончилось. */
const run = (watch: SettleWatch, frames: [number, Frame][]) => {
  for (const [at, shot] of frames) {
    const end = watch.see(shot, at)

    if (end) return { at, end }
  }

  return null
}

const BLANK = frame()
const PAGE = frame([11, 12, 13, 14, 21, 22, 23, 24])

describe('changedCells', () => {
  it('находит поменявшиеся клетки и не видит одинаковые кадры', () => {
    expect(changedCells(BLANK, frame())).toEqual([])
    expect(changedCells(BLANK, frame([5, 37]))).toEqual([5, 37])
  })

  it('кадр другого размера - перемена целиком', () => {
    expect(changedCells(BLANK, { bitmap: Buffer.alloc(16), width: 2, height: 2 })).toEqual([-1])
  })
})

describe('SettleWatch', () => {
  it('после действия: перемена и тишина - снимок сразу, а не через фиксированную паузу', () => {
    const watch = new SettleWatch(AFTER_ACTION)

    // Кадр до действия, сразу после - страница поменялась, дальше тихо.
    expect(
      run(watch, [
        [0, BLANK],
        [40, PAGE],
        [100, PAGE],
        [160, PAGE],
        [250, PAGE],
      ]),
    ).toEqual({
      at: 250,
      end: 'settled',
    })
    expect(watch.hasChanged).toBe(true)
  })

  it('после действия без перемен ждёт недолго и отвечает «ничего не поменялось»', () => {
    const watch = new SettleWatch(AFTER_ACTION)
    const result = run(
      watch,
      [0, 60, 120, 180, 240, 300, 360].map((at): [number, Frame] => [at, BLANK]),
    )

    expect(result).toEqual({ at: 360, end: 'still' })
    expect(watch.hasChanged).toBe(false)
  })

  it('каретка и секунды часов - мелочь, а не перемена', () => {
    const watch = new SettleWatch(AFTER_ACTION)
    const blink = (at: number): [number, Frame] => [at, frame(at % 120 === 0 ? [55] : [])]

    expect(run(watch, [0, 60, 120, 180, 240, 300, 360].map(blink))?.end).toBe('still')
  })

  it('крутилка, которая не останавливается, через ANIMATION_MS уже не держит снимок', () => {
    const watch = new SettleWatch(AFTER_ACTION)
    // Четыре клетки крутилки меняются каждый кадр, остальной экран стоит.
    const spinner = (at: number): [number, Frame] => [
      at,
      frame(at % 120 === 0 ? [44, 45, 54, 55] : [45, 46, 55, 56]),
    ]
    const result = run(
      watch,
      Array.from({ length: 30 }, (_, index) => spinner(index * 60)),
    )

    expect(result?.end).toBe('settled')
    expect(result?.at).toBeLessThan(AFTER_ACTION.capMs)
  })

  it('мигающий значок в строке меню не держит снимок: смотрится только рабочая часть', () => {
    // Строка меню - первая строка клеток; рабочая часть - ниже неё.
    const watch = new SettleWatch(AFTER_ACTION, { area: { x: 0, y: 24, width: 240, height: 216 } })
    const menuBlink = (at: number): [number, Frame] => [
      at,
      frame(at % 120 === 0 ? [1, 2, 3, 4] : []),
    ]

    expect(run(watch, [0, 60, 120, 180, 240, 300, 360].map(menuBlink))?.end).toBe('still')
  })

  it('мигание в каждом втором кадре - анимация, и её помнят следующие ожидания', () => {
    const watch = new SettleWatch(AFTER_ACTION)
    // Четыре клетки меняются почти каждый кадр, но не подряд: мигающий значок.
    const blink = (index: number): [number, Frame] => [
      index * 60,
      frame(index % 3 === 0 ? [] : index % 2 === 0 ? [70, 71, 72, 73] : [80, 81, 82, 83]),
    ]
    const result = run(
      watch,
      Array.from({ length: 30 }, (_, index) => blink(index)),
    )

    expect(result?.end).toBe('settled')
    expect(result?.at).toBeLessThan(1000)
    expect([...watch.found].sort((a, b) => a - b)).toEqual([70, 71, 72, 73, 80, 81, 82, 83])

    // Следующее ожидание знает их сразу: без перемен - «ничего не поменялось».
    const next = new SettleWatch(AFTER_ACTION, { animated: watch.found })

    expect(
      run(
        next,
        Array.from({ length: 8 }, (_, index) => blink(index)),
      )?.end,
    ).toBe('still')
  })

  it('экран меняется всё время целиком - упирается в потолок', () => {
    const watch = new SettleWatch(AFTER_ACTION)
    // Прокрутка и загрузка: каждый кадр другие клетки, анимацией это не станет.
    const moving = (index: number): [number, Frame] => [
      index * 60,
      frame([index % 100, (index * 7) % 100, (index * 13) % 100]),
    ]

    expect(
      run(
        watch,
        Array.from({ length: 40 }, (_, index) => moving(index)),
      ),
    ).toEqual({
      at: 1500,
      end: 'cap',
    })
  })

  it('ожидание по просьбе модели: без перемен ждёт до конца срока', () => {
    const watch = new SettleWatch(waitPlan(3000))
    const frames = Array.from({ length: 60 }, (_, index): [number, Frame] => [index * 60, BLANK])

    expect(run(watch, frames)).toEqual({ at: 3000, end: 'cap' })
  })

  it('ожидание по просьбе модели: страница загрузилась за полсекунды - снимок вскоре после', () => {
    const watch = new SettleWatch(waitPlan(3000))
    const frames = Array.from({ length: 60 }, (_, index): [number, Frame] => [
      index * 60,
      index * 60 >= 480 ? PAGE : BLANK,
    ])
    const result = run(watch, frames)

    expect(result?.end).toBe('settled')
    // Тишина для трёх секунд ожидания - 600 мс после перемены.
    expect(result?.at).toBe(1080)
  })

  it('долгое ожидание требует долгой тишины: шаги полосы прогресса раз в секунду его не кончают', () => {
    expect(waitPlan(10_000).quietMs).toBe(2000)
    expect(waitPlan(1000).quietMs).toBe(300)
  })
})
