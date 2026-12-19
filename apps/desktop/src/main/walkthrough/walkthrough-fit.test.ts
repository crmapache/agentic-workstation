import { it, vi, expect, describe } from 'vitest'

import type { Frame } from '../computer/screen-settle'
import { fitLit, LIT_PAD, fitOnScreen, searchRegion } from './walkthrough-fit'
import type { ScreenSample } from './walkthrough-fit'

/** Белый кадр, на котором рисуют тёмные прямоугольники - слова, значки - и рамки блоков. */
const canvas = (width: number, height: number) => {
  const bitmap = Buffer.alloc(width * height * 4, 255)
  const paint = (x: number, y: number) => {
    bitmap.fill(40, (y * width + x) * 4, (y * width + x) * 4 + 3)
  }

  return {
    /** Сплошной прямоугольник, края включительно: слово, значок. */
    fill(x0: number, y0: number, x1: number, y1: number) {
      for (let y = y0; y <= y1; y += 1) for (let x = x0; x <= x1; x += 1) paint(x, y)

      return this
    },
    /** Рамка в пиксель: край блока. */
    frame(x0: number, y0: number, x1: number, y1: number) {
      for (let x = x0; x <= x1; x += 1) {
        paint(x, y0)
        paint(x, y1)
      }

      for (let y = y0; y <= y1; y += 1) {
        paint(x0, y)
        paint(x1, y)
      }

      return this
    },
    sample(scale = 1, origin = { x: 0, y: 0 }): ScreenSample {
      const frame: Frame = { bitmap, width, height }

      return { frame, origin, scale }
    },
  }
}

/** Рамка модели по углам. */
const box = (x0: number, y0: number, x1: number, y1: number) => ({
  x: x0,
  y: y0,
  width: x1 - x0,
  height: y1 - y0,
})

describe('fitLit', () => {
  it('рамка с пустым местом сжимается до слова, поле обычное', () => {
    const sample = canvas(300, 200).fill(100, 80, 140, 92).sample()

    // Край слова - и пиксели по обе стороны перепада: вырез шире слова на пиксель с каждой стороны.
    expect(fitLit(sample, box(60, 60, 260, 130))).toEqual({
      box: box(99, 79, 142, 94),
      pad: LIT_PAD,
    })
  })

  it('слово, которое рамка перерезала, но в основном внутри, берётся целиком', () => {
    const sample = canvas(300, 200).fill(100, 80, 140, 92).sample()

    expect(fitLit(sample, box(110, 75, 160, 100))?.box).toEqual(box(99, 79, 142, 94))
  })

  it('строка, задетая краем рамки, остаётся снаружи, а поле сжимается, чтобы её не резать', () => {
    const sample = canvas(300, 200).fill(100, 80, 140, 92).fill(100, 101, 150, 113).sample()
    const fitted = fitLit(sample, box(95, 75, 150, 105))

    expect(fitted?.box).toEqual(box(99, 79, 142, 94))
    // Строка ниже - в 6 пикселях: поле на кайму меньше.
    expect(fitted?.pad).toBe(4)
  })

  it('точка чужой строки внутри рамки не тянет за собой строку', () => {
    const sample = canvas(300, 200)
      .fill(100, 60, 140, 72)
      .fill(146, 60, 180, 72)
      .fill(183, 70, 185, 72)
      .fill(100, 84, 150, 96)
      .sample()

    expect(fitLit(sample, box(95, 70, 200, 100))).toEqual({
      box: box(99, 83, 152, 98),
      pad: 7,
    })
  })

  it('рамка кончилась раньше строки - строка целиком', () => {
    const sample = canvas(300, 200)
      .fill(100, 80, 140, 92)
      .fill(145, 80, 185, 92)
      .fill(190, 80, 230, 92)
      .sample()

    expect(fitLit(sample, box(95, 75, 200, 98))?.box).toEqual(box(99, 79, 232, 94))
  })

  it('одно слово в строке - только оно, поле до соседа', () => {
    const sample = canvas(300, 200)
      .fill(100, 80, 140, 92)
      .fill(150, 80, 190, 92)
      .fill(200, 80, 240, 92)
      .sample()

    expect(fitLit(sample, box(95, 75, 143, 98))).toEqual({
      box: box(99, 79, 142, 94),
      pad: 5,
    })
  })

  it('подпись внутри кнопки - вырез по рамке кнопки', () => {
    const sample = canvas(300, 200).frame(90, 70, 170, 100).fill(105, 80, 155, 90).sample()

    expect(fitLit(sample, box(103, 78, 157, 92))?.box).toEqual(box(89, 69, 172, 102))
  })

  it('блок, плотно обнимающий своё содержимое (кнопка, переключатель), светится целиком', () => {
    const sample = canvas(300, 200).frame(90, 70, 200, 110).fill(100, 84, 190, 96).sample()

    expect(fitLit(sample, box(85, 65, 205, 115))).toEqual({
      box: box(89, 69, 202, 112),
      pad: LIT_PAD,
    })
  })

  it('просторный блок светится только содержимым, поле не задевает его край', () => {
    const sample = canvas(300, 200).frame(50, 60, 280, 120).fill(60, 80, 120, 92).sample()
    const fitted = fitLit(sample, box(45, 55, 285, 125))

    expect(fitted?.box).toEqual(box(59, 79, 122, 94))
    // Край блока слева - в 7 пикселях от текста: поле уже, чем край минус воздух каймы.
    expect(fitted?.pad).toBe(5)
  })

  it('линия через весь кадр не берётся: её конец не виден', () => {
    const sample = canvas(300, 200).fill(100, 80, 140, 92).fill(0, 140, 299, 140).sample()

    expect(fitLit(sample, box(90, 70, 160, 150))).toEqual({
      box: box(99, 79, 142, 94),
      pad: LIT_PAD,
    })
  })

  it('пустая рамка - null: вырез встаёт по ней как есть', () => {
    expect(fitLit(canvas(300, 200).sample(), box(60, 60, 260, 130))).toBeNull()
  })

  it('кадр в двойной плотности - ответ в точках экрана от его угла', () => {
    const sample = canvas(400, 300).fill(100, 80, 140, 92).sample(2, { x: 1000, y: 500 })

    expect(fitLit(sample, box(1030, 520, 1090, 560))).toEqual({
      box: { x: 1049.5, y: 539.5, width: 21.5, height: 7.5 },
      pad: LIT_PAD,
    })
  })
})

describe('searchRegion', () => {
  it('рамка с запасом в три четверти стороны (не меньше 32 точек), в пределах дисплея', () => {
    expect(searchRegion(box(10, 100, 200, 300), box(0, 0, 1000, 800))).toEqual(
      box(0, 0, 342.5, 450),
    )
    expect(searchRegion(box(400, 300, 440, 320), box(0, 0, 1000, 800))).toEqual(
      box(368, 268, 472, 352),
    )
  })
})

describe('fitOnScreen', () => {
  const asIs = { box: box(60, 60, 260, 130), pad: LIT_PAD }

  it('без снимка области и при сбое - рамка как есть', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)

    await expect(fitOnScreen(undefined, box(0, 0, 300, 200), asIs.box)).resolves.toEqual(asIs)
    await expect(
      fitOnScreen(() => Promise.reject(new Error('gone')), box(0, 0, 300, 200), asIs.box),
    ).resolves.toEqual(asIs)
  })

  it('снимает область вокруг рамки и подгоняет по ней', async () => {
    const sample = vi.fn(() => Promise.resolve(canvas(300, 200).fill(100, 80, 140, 92).sample()))

    await expect(fitOnScreen(sample, box(0, 0, 300, 200), asIs.box)).resolves.toEqual({
      box: box(99, 79, 142, 94),
      pad: LIT_PAD,
    })
    expect(sample).toHaveBeenCalledWith(box(0, 7.5, 300, 182.5))
  })
})
