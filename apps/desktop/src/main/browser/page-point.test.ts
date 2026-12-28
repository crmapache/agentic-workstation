import { it, expect, describe, afterEach } from 'vitest'

import { BrowserAgent } from './browser-agent'
import { pageDelta, pagePoint, noteScript, scriptNote } from './page-point'
import { screenshot } from './page-shot'
import { callOf, FakeHub } from './__fixtures__/fake-hub'

const agents: BrowserAgent[] = []

afterEach(async () => {
  await Promise.all(agents.splice(0).map((agent) => agent.dispose()))
})

/** Вкладка с окном этого размера в CSS-пикселях. */
const setup = async (size: { width: number; height: number; dpr?: number; zoom?: number }) => {
  const hub = new FakeHub()
  const view = { dpr: 2, zoom: 1, ...size }

  hub.connect('work', 'Work')
  hub.cdp.set('Page.getLayoutMetrics', () => ({
    cssVisualViewport: {
      pageX: 0,
      pageY: 400,
      clientWidth: view.width,
      clientHeight: view.height,
      zoom: view.zoom,
    },
    cssContentSize: { width: view.width, height: 5000 },
  }))
  hub.cdp.set('Runtime.evaluate', () => ({ result: { value: view.dpr } }))
  hub.cdp.set('Page.captureScreenshot', () => ({ data: 'PNG' }))

  const agent = new BrowserAgent(hub)

  agents.push(agent)

  return { hub, view, page: await agent.open(callOf('p1'), '') }
}

const PRESS = { kind: 'press' } as const

describe('точка с картинки', () => {
  it('окно до 1280 - число в число; широкое, 90% и плотность экрана - в точки страницы', async () => {
    const cases = [
      { size: { width: 1280, height: 800, dpr: 1 }, at: [640, 400], to: [640, 400] },
      { size: { width: 900, height: 700, dpr: 2 }, at: [640, 400], to: [640, 400] },
      { size: { width: 1920, height: 917, dpr: 1 }, at: [640, 400], to: [960, 600] },
      { size: { width: 1920, height: 917, dpr: 2 }, at: [640, 400], to: [960, 600] },
      // Окно 1920 при масштабе страницы 90%: 2133 CSS-пикселя.
      { size: { width: 2133, height: 1019, dpr: 1.8, zoom: 0.9 }, at: [640, 300], to: [1067, 500] },
      { size: { width: 2560, height: 1300, dpr: 2 }, at: [1280, 650], to: [2559, 1299] },
    ] as const

    for (const { size, at, to } of cases) {
      const { page } = await setup(size)

      await screenshot(page, { kind: 'view' })

      const point = await pagePoint(page, { x: at[0], y: at[1] }, PRESS)

      expect([point.x, point.y]).toEqual(to)
      expect(point.shown).toEqual({ x: at[0], y: at[1] })
    }
  })

  it('прокрутка - в тех же пикселях, что и точки', async () => {
    const { page } = await setup({ width: 1920, height: 917 })

    expect(await pageDelta(page, 0, 611)).toEqual({ x: 0, y: 917 })
    expect(await pageDelta(page, 0, 0)).toEqual({ x: 0, y: 0 })
  })

  it('полоса прокрутки сдвинула ширину - точка с прежней картинки; окно другое - отказ', async () => {
    const { page, view } = await setup({ width: 1920, height: 917 })

    await screenshot(page, { kind: 'view' })
    view.width = 1905
    expect(await pagePoint(page, { x: 640, y: 400 }, PRESS)).toMatchObject({ x: 960, y: 600 })

    view.width = 1400
    await expect(pagePoint(page, { x: 640, y: 400 }, PRESS)).rejects.toThrow(
      /another window size.*Nothing was clicked.*Take a new screenshot/,
    )
  })

  it('последняя картинка - вся страница: точка с неё - отказ, колесу - можно', async () => {
    const { page } = await setup({ width: 1920, height: 917 })

    await screenshot(page, { kind: 'page' })
    await expect(pagePoint(page, { x: 640, y: 400 }, PRESS)).rejects.toThrow(/full page/)
    expect(await pagePoint(page, { x: 640, y: 400 }, { kind: 'wheel' })).toMatchObject({
      x: 960,
      y: 600,
    })
    await expect(
      screenshot(page, { kind: 'area', from: { x: 0, y: 0 }, to: { x: 100, y: 100 } }),
    ).rejects.toThrow(/full page/)

    await screenshot(page, { kind: 'view' })
    expect(await pagePoint(page, { x: 640, y: 400 }, PRESS)).toMatchObject({ x: 960, y: 600 })
  })

  it('за краем картинки - отказ с её размером, а не клик в пустоту', async () => {
    const { page } = await setup({ width: 1920, height: 917 })

    await expect(pagePoint(page, { x: 1500, y: 400 }, PRESS)).rejects.toThrow(
      '(1500, 400) is outside the visible part: its screenshot is 1280x611.',
    )
  })

  it('области вблизи - с места, названного пикселями картинки', async () => {
    const { hub, page } = await setup({ width: 1920, height: 917 })
    const shot = await screenshot(page, {
      kind: 'area',
      from: { x: 840, y: 300 },
      to: { x: 640, y: 200 },
    })
    const clip = hub
      .calls('cdp')
      .findLast((item) => item.params['method'] === 'Page.captureScreenshot')?.params['params']

    expect(clip).toMatchObject({ clip: { x: 960, y: 700, width: 300, height: 150 } })
    expect(shot.note).toContain('only to read')
  })
})

describe('числа из скрипта - не точка картинки', () => {
  const RECT = '(() => { const r = el.getBoundingClientRect(); return [r.left, r.top] })()'

  it('широкое окно: сразу после замера - отказ, после картинки - только сами эти числа', async () => {
    const { page } = await setup({ width: 1920, height: 917 })

    await screenshot(page, { kind: 'view' })
    expect(noteScript(page, RECT, '[812.5, 431]')).toBe(true)
    expect(await scriptNote(page)).toMatch(/page \(CSS\) pixels.*return the element itself/)
    // Середину модель считает сама - по числам её не узнать, поэтому отказ на любую точку.
    await expect(pagePoint(page, { x: 860, y: 450 }, PRESS)).rejects.toThrow(
      /may be page \(CSS\) pixels from your script.*return the element itself/,
    )

    await screenshot(page, { kind: 'view' })
    expect(await pagePoint(page, { x: 542, y: 287 }, PRESS)).toMatchObject({ x: 813, y: 431 })
    await expect(pagePoint(page, { x: 812, y: 431 }, PRESS)).rejects.toThrow(/from your script/)
  })

  it('подпись expect есть на картинке, а у тех же чисел страницы её нет - точка с картинки', async () => {
    const { hub, page } = await setup({ width: 1920, height: 917 })
    /** Кнопки по местам страницы: на каком расстоянии от точки что лежит. */
    const names = new Map([
      [960, 'Pay'],
      [640, 'Cancel'],
    ])
    const under = { name: '' }

    hub.cdp.set('DOM.getNodeForLocation', (params) => {
      under.name = names.get(params['x'] as number) ?? 'Row'

      return { backendNodeId: 1 }
    })
    hub.cdp.set('Accessibility.getPartialAXTree', () => ({
      nodes: [
        {
          nodeId: '1',
          role: { value: 'button' },
          name: { value: under.name },
          backendDOMNodeId: 1,
        },
      ],
    }))
    await screenshot(page, { kind: 'view' })
    noteScript(page, RECT, '[812.5, 431]')

    const at = { x: 640, y: 400 }

    expect(await pagePoint(page, at, { kind: 'press', expect: 'Pay' })).toMatchObject({ x: 960 })
    // Подпись там, куда попали бы пиксели страницы, - значит, это они.
    await expect(pagePoint(page, at, { kind: 'press', expect: 'Cancel' })).rejects.toThrow(
      /from your script/,
    )
    // «Select» и там, и там: какая из строк нужна, подпись не скажет.
    names.clear()
    await expect(pagePoint(page, at, { kind: 'press', expect: 'Row' })).rejects.toThrow(
      /from your script/,
    )
  })

  it('окно до 1280: пиксели одни и те же - числа скрипта годятся и предупреждения нет', async () => {
    const { page } = await setup({ width: 1280, height: 800 })

    expect(noteScript(page, RECT, '[812.5, 431]')).toBe(true)
    expect(await scriptNote(page)).toBeNull()
    expect(await pagePoint(page, { x: 812, y: 431 }, PRESS)).toMatchObject({ x: 812, y: 431 })
  })

  it('скрипт мест не мерил - его числа ничего не значат', async () => {
    const { page } = await setup({ width: 1920, height: 917 })

    expect(noteScript(page, 'document.title.length', '640')).toBe(false)
    expect(await pagePoint(page, { x: 640, y: 400 }, PRESS)).toMatchObject({ x: 960, y: 600 })
  })
})
