import { it, expect, describe } from 'vitest'

import { planArea, planPage, planView, PAGE_MAX_SIDE } from './screenshot-plan'
import { patchesOf, viewScale, PATCHES_MAX, VIEW_MAX_SIDE } from './view-scale'

const viewport = { x: 0, y: 300, width: 1280, height: 800 }
/** Окно владельца на внешнем мониторе: с него снят замер ADR 0301. */
const wide = { x: 0, y: 300, width: 1920, height: 917 }

describe('картинка видимой части', () => {
  it('окно до 1280 точек - пиксель картинки равен пикселю страницы, на Retina тоже', () => {
    const plan = planView({
      viewport,
      content: { width: 1280, height: 9000 },
      devicePixelRatio: 2,
    })

    expect(plan.clip).toEqual({ x: 0, y: 300, width: 1280, height: 800, scale: 0.5 })
    expect(plan.output).toEqual({ width: 1280, height: 800 })
    expect(plan.scale).toBe(1)
    expect(plan.captureBeyondViewport).toBe(false)
  })

  it('широкое окно ужимается до 1280 по длинной стороне - при плотности 1 и 2 одинаково', () => {
    for (const devicePixelRatio of [1, 2]) {
      const plan = planView({ viewport: wide, content: wide, devicePixelRatio })

      expect(plan.output).toEqual({ width: 1280, height: 611 })
      expect(plan.scale).toBeCloseTo(1280 / 1920)
      expect(plan.clip.scale).toBeCloseTo(1280 / 1920 / devicePixelRatio)
    }
  })

  it('стоит меньше половины прежней: 2000 точек по длинной стороне', () => {
    const { output } = planView({ viewport: wide, content: wide, devicePixelRatio: 2 })

    expect(patchesOf(output.width, output.height)).toBeLessThan(patchesOf(2000, 955) / 2)
  })

  it('масштаб страницы 90%: область в DIP, картинка - в тех же пределах', () => {
    // Как WhatsApp на Retina при масштабе 90%: devicePixelRatio 2 * 0.9, CSS-окно шире на 1/0.9.
    const plan = planView({
      viewport: { x: 0, y: 100, width: 2000, height: 900 },
      content: { width: 2000, height: 900 },
      devicePixelRatio: 1.8,
      zoom: 0.9,
    })

    expect(plan.clip.y).toBeCloseTo(90)
    expect(plan.clip.width).toBeCloseTo(1800)
    expect(plan.clip.height).toBeCloseTo(810)
    expect(plan.output).toEqual({ width: 1280, height: 576 })
    // Пиксели картинки - DIP на плотность экрана (2) и на масштаб снимка.
    expect(plan.clip.width * 2 * plan.clip.scale).toBeCloseTo(1280)
  })

  it('квадратное и высокое окно - не крупнее клеток, после которых API ужимает картинку сам', () => {
    for (const view of [
      { width: 1280, height: 1280 },
      { width: 1200, height: 1900 },
      { width: 2560, height: 1440 },
      { width: 900, height: 700 },
    ]) {
      const scale = viewScale(view)
      const [width, height] = [view.width * scale, view.height * scale].map(Math.round)

      expect(patchesOf(width ?? 0, height ?? 0)).toBeLessThanOrEqual(PATCHES_MAX)
      expect(Math.max(width ?? 0, height ?? 0)).toBeLessThanOrEqual(VIEW_MAX_SIDE)
    }

    expect(viewScale({ width: 900, height: 700 })).toBe(1)
  })
})

describe('картинка всей страницы', () => {
  it('длинная страница режется по высоте и не длиннее 2000', () => {
    const plan = planPage({
      viewport,
      content: { width: 1280, height: 16_384 },
      devicePixelRatio: 2,
    })

    expect(plan.clip).toMatchObject({ x: 0, y: 0, width: 1280, height: 2560 })
    expect(plan.cut).toEqual({ shown: 2560, total: 16_384 })
    expect(plan.output).toEqual({ width: 1000, height: PAGE_MAX_SIDE })
    expect(plan.captureBeyondViewport).toBe(true)
  })

  it('невысокая страница - в масштабе видимой части, а не растянутая до 2000', () => {
    const plan = (height: number) =>
      planPage({ viewport: wide, content: { width: 1920, height }, devicePixelRatio: 2 }).output

    // Чуть выше окна: раньше - 2000x1146, клеток вдвое больше.
    expect(plan(1100)).toEqual({ width: 1280, height: 733 })
    // Ровно столько страницы влезает в 2000 при том же размере текста.
    expect(plan(3000)).toEqual({ width: 1280, height: PAGE_MAX_SIDE })
    // Дальше ужимает предел, как и прежде.
    expect(plan(3840)).toEqual({ width: 1000, height: PAGE_MAX_SIDE })
  })

  it('короткая страница целиком, без пометки об обрезке; мельче экрана не растягивается', () => {
    const plan = planPage({
      viewport,
      content: { width: 1000, height: 1500 },
      devicePixelRatio: 1,
    })

    expect(plan.cut).toBeNull()
    expect(plan.clip).toMatchObject({ width: 1000, height: 1500, scale: 1 })
  })

  it('пустая страница и странный devicePixelRatio не ломают план', () => {
    const plan = planPage({ viewport, content: { width: 0, height: 0 }, devicePixelRatio: 0 })

    expect(plan.clip).toMatchObject({ width: 1, height: 1, scale: 1 })
  })
})

describe('картинка области', () => {
  it('в полном размере экрана - с места прокрутки; крупная - в пределах видимой части', () => {
    const metrics = { viewport: wide, content: wide, devicePixelRatio: 2 }
    const small = planArea(metrics, { x: 960, y: 100, width: 400, height: 200 })
    const large = planArea(metrics, { x: 0, y: 0, width: 1920, height: 917 })

    expect(small.clip).toEqual({ x: 960, y: 400, width: 400, height: 200, scale: 1 })
    expect(small.output).toEqual({ width: 800, height: 400 })
    expect(large.output).toEqual({ width: 1280, height: 611 })
  })
})
