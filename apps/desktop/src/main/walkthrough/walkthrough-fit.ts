import type { MarkBox, MarkPoint } from '@shared/walkthrough'

import type { Frame } from '../computer/screen-settle'
import { gapOf, inkAtoms, isWithin } from './walkthrough-ink'
import type { Atom, PixelRect } from './walkthrough-ink'
import { pickLit } from './walkthrough-pick'

/**
 * Подсветка по содержимому (ADR 0246). Модель ставит рамку на глаз по уменьшенному снимку: то с
 * пустым местом сбоку, то через край текста или соседнего блока. IDE снимает область вокруг рамки
 * в полной плотности и смотрит, что там на самом деле: что светить, решает walkthrough-pick, а поле
 * выреза одно на все стороны - от краёв подсвеченного, и сжимается, чтобы кайма не легла на
 * соседа.
 */

/** Область экрана пикселями: кадр, где на экране его левый верхний угол и пикселей на точку. */
export type ScreenSample = { frame: Frame; origin: MarkPoint; scale: number }

/** Подсвеченное в точках экрана и поле выреза вокруг него - одно на все стороны. */
export type LitBox = { box: MarkBox; pad: number }

/** Поле выреза, когда рядом ничего нет; ради соседа сжимается, но не уже PAD_FLOOR. */
export const LIT_PAD = 10
const PAD_FLOOR = 2

/** От каймы до чужого текста: половина её толщины и воздух. */
const RING_CLEAR = 2

/**
 * Столько вокруг рамки модели смотреть, не перерезала ли она что-то: не меньше LIT_SEARCH точек и
 * трёх четвертей её стороны: строку, накрытую на 60%, надо увидеть до конца.
 */
const LIT_SEARCH = 32
const SEARCH_SHARE = 0.75

/**
 * Больше элементов в области - это фотография или видео, а не интерфейс: подгонять не к чему, и
 * разбор занял бы заметное время. Вырез встаёт по рамке модели.
 */
const ATOMS_MAX = 20_000

/** Где смотреть содержимое: рамка модели с запасом вокруг, в пределах дисплея. */
export const searchRegion = (box: MarkBox, bounds: MarkBox): MarkBox => {
  const aroundX = Math.max(LIT_SEARCH, box.width * SEARCH_SHARE)
  const aroundY = Math.max(LIT_SEARCH, box.height * SEARCH_SHARE)
  const x = Math.max(bounds.x, box.x - aroundX)
  const y = Math.max(bounds.y, box.y - aroundY)
  const right = Math.min(bounds.x + bounds.width, box.x + box.width + aroundX)
  const bottom = Math.min(bounds.y + bounds.height, box.y + box.height + aroundY)

  return { x, y, width: Math.max(1, right - x), height: Math.max(1, bottom - y) }
}

/** Рамка в точках экрана - в пиксели кадра, в его пределах. */
const toPixels = ({ frame, origin, scale }: ScreenSample, box: MarkBox): PixelRect => ({
  x0: Math.max(0, Math.round((box.x - origin.x) * scale)),
  y0: Math.max(0, Math.round((box.y - origin.y) * scale)),
  x1: Math.min(frame.width - 1, Math.round((box.x + box.width - origin.x) * scale) - 1),
  y1: Math.min(frame.height - 1, Math.round((box.y + box.height - origin.y) * scale) - 1),
})

/** Пиксели кадра - в точки экрана. */
const toScreen = ({ origin, scale }: ScreenSample, rect: PixelRect): MarkBox => ({
  x: origin.x + rect.x0 / scale,
  y: origin.y + rect.y0 / scale,
  width: (rect.x1 - rect.x0 + 1) / scale,
  height: (rect.y1 - rect.y0 + 1) / scale,
})

/**
 * Поле выреза в точках: обычное, а если рядом чужое - на кайму меньше зазора до него, кратно
 * половине точки.
 */
const padAround = (atoms: readonly Atom[], lit: PixelRect, scale: number): number => {
  let gap = (LIT_PAD + RING_CLEAR) * scale

  for (const atom of atoms) {
    // Рамка элемента ближе любой его клетки: дальше неё - не ближе уже найденного.
    if (isWithin(atom.box, lit) || gapOf(lit, atom.box) >= gap) continue

    for (const cell of atom.cells) gap = Math.min(gap, gapOf(lit, cell))
  }

  const room = Math.floor((gap / scale - RING_CLEAR) * 2) / 2

  return Math.min(LIT_PAD, Math.max(PAD_FLOOR, room))
}

/**
 * Рамка модели (в точках экрана), подогнанная к содержимому кадра вокруг неё; содержимого нет -
 * null, и вырез встаёт по рамке как есть.
 */
export const fitLit = (sample: ScreenSample, box: MarkBox): LitBox | null => {
  const { frame, scale } = sample
  const model = toPixels(sample, box)

  if (model.x1 < model.x0 || model.y1 < model.y0) return null

  const atoms = inkAtoms(frame, Math.max(1, Math.round(scale)))

  if (atoms.length > ATOMS_MAX) return null

  const isCut = ({ box: rect }: Atom) =>
    rect.x0 <= 0 || rect.y0 <= 0 || rect.x1 >= frame.width - 1 || rect.y1 >= frame.height - 1
  const lit = pickLit(atoms, model, scale, isCut)

  return lit && { box: toScreen(sample, lit), pad: padAround(atoms, lit, scale) }
}

/**
 * Подсветка для рамки модели: снять область вокруг неё и подогнать. Снять не вышло (дисплей
 * пропал, нет доступа к экрану) - рамка как есть с обычным полем: показ важнее подгонки.
 */
export const fitOnScreen = async (
  sample: ((region: MarkBox) => Promise<ScreenSample>) | undefined,
  bounds: MarkBox,
  box: MarkBox,
): Promise<LitBox> => {
  const asIs = { box, pad: LIT_PAD }

  if (!sample) return asIs

  try {
    return fitLit(await sample(searchRegion(box, bounds)), box) ?? asIs
  } catch (error) {
    console.warn('[walkthrough] the highlight was not fitted:', error)

    return asIs
  }
}
