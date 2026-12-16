/**
 * Когда экран успокоился (ADR 0216): вместо слепой паузы перед снимком - кадры подряд, пока
 * картинка не перестанет меняться. Чистая логика без Electron: кадры - BGRA-байты одного размера
 * (NativeImage.toBitmap), время - миллисекунды от начала.
 *
 * Смотрится только рабочая часть дисплея (без строки меню и Dock: там мигают значки - замер в
 * ADR 0216). Она делится на клетки; клетка «поменялась», если поменялся хоть один её отсчёт.
 * Мелочь (каретка, секунды в часах) - не перемена: таких клеток не больше NOISE_CELLS. Клетка,
 * которая меняется без перерыва дольше ANIMATION_MS или почти в каждом кадре (крутилка, мигающий
 * значок, небольшое видео), - анимация: её дальше не смотрим, иначе экран не успокоился бы
 * никогда. Анимацией становится не больше десятой части клеток: сплошная перемена - это сам
 * экран (прокрутка, загрузка), её не прячем.
 */

/** Кадр экрана: BGRA, 4 байта на пиксель, строки без отступов. */
export type Frame = { bitmap: Buffer; width: number; height: number }

/** Где смотреть перемены - в пикселях кадра. */
export type Area = { x: number; y: number; width: number; height: number }

/**
 * Сколько ждать. capMs - потолок; quietMs - столько тишины после перемены, и экран готов;
 * idleMs - перемен не было столько, и ждать нечего (после действия); null - перемен ждать до
 * потолка (модель просила подождать: что-то должно случиться).
 */
export type SettlePlan = { capMs: number; quietMs: number; idleMs: number | null }

/** Чем кончилось: settled - перемена и тишина, still - перемен не было, cap - упёрлись в потолок. */
export type SettleEnd = 'settled' | 'still' | 'cap'

/** После действия руки: приложение отвечает за десятки миллисекунд, загрузка - дольше. */
export const AFTER_ACTION: SettlePlan = { capMs: 1500, quietMs: 200, idleMs: 350 }

/** После запуска приложения: окно открывается, встаёт на место и рисует содержимое. */
export const AFTER_OPEN: SettlePlan = { capMs: 3000, quietMs: 400, idleMs: 1200 }

/**
 * Модель попросила подождать waitMs: ждём перемены и тишины после неё, не дольше waitMs. Чем
 * дольше обещанное ожидание, тем дольше тишина: сборка с полосой прогресса, обновляющейся раз в
 * секунду, не должна «успокоиться» между двумя шагами полосы.
 */
export const waitPlan = (waitMs: number): SettlePlan => ({
  capMs: waitMs,
  quietMs: Math.min(2000, Math.max(300, Math.round(waitMs * 0.2))),
  idleMs: null,
})

/**
 * Кончилось ли ожидание в момент at, если последняя перемена была в lastChangeAt (null - не было):
 * одно правило для экрана (кадры) и для страницы браузера (перемены DOM).
 */
export const settleEnd = (
  { capMs, quietMs, idleMs }: SettlePlan,
  lastChangeAt: number | null,
  at: number,
): SettleEnd | null => {
  if (lastChangeAt !== null && at - lastChangeAt >= quietMs) return 'settled'
  if (lastChangeAt === null && idleMs !== null && at >= idleMs) return 'still'
  if (at >= capMs) return 'cap'

  return null
}

/** Клетка сравнения в пикселях кадра и шаг отсчётов внутри неё. */
const CELL_PX = 24
const SAMPLE_STEP = 2

/** Сумма разниц трёх каналов, ниже которой пиксель тот же (сглаживание, шум захвата). */
const PIXEL_TOLERANCE = 24

/** Столько поменявшихся клеток - ещё мелочь: каретка, секунды в часах. */
const NOISE_CELLS = 2

/** Клетка меняется без перерыва дольше этого - анимация, её больше не смотрим. */
const ANIMATION_MS = 900

/** Клетка поменялась в RESTLESS_HITS из последних RESTLESS_WINDOW сравнений - мигает, анимация. */
const RESTLESS_WINDOW = 8
const RESTLESS_HITS = 5

/** Больше этой доли клеток анимацией не становится: остальное - перемена самого экрана. */
const ANIMATED_SHARE_MAX = 0.1

/** Клетки области в сетке кадра: первая и последняя строка и колонка. */
const cellRange = (frame: Frame, area: Area | undefined) => {
  const box = area ?? { x: 0, y: 0, width: frame.width, height: frame.height }

  return {
    columns: Math.ceil(frame.width / CELL_PX),
    rowFrom: Math.max(0, Math.floor(box.y / CELL_PX)),
    rowTo: Math.min(Math.ceil(frame.height / CELL_PX), Math.ceil((box.y + box.height) / CELL_PX)),
    columnFrom: Math.max(0, Math.floor(box.x / CELL_PX)),
    columnTo: Math.min(Math.ceil(frame.width / CELL_PX), Math.ceil((box.x + box.width) / CELL_PX)),
  }
}

/** Клетки области, где кадры a и b различаются: номера клеток по строкам всего кадра. */
export const changedCells = (a: Frame, b: Frame, area?: Area): number[] => {
  if (a.width !== b.width || a.height !== b.height) return [-1]

  const { columns, rowFrom, rowTo, columnFrom, columnTo } = cellRange(a, area)
  const changed: number[] = []
  const stride = a.width * 4

  for (let row = rowFrom; row < rowTo; row += 1) {
    for (let column = columnFrom; column < columnTo; column += 1) {
      const top = row * CELL_PX
      const left = column * CELL_PX
      const bottom = Math.min(a.height, top + CELL_PX)
      const right = Math.min(a.width, left + CELL_PX)
      let isChanged = false

      for (let y = top; y < bottom && !isChanged; y += SAMPLE_STEP) {
        for (let x = left; x < right; x += SAMPLE_STEP) {
          const at = y * stride + x * 4
          const difference =
            Math.abs((a.bitmap[at] ?? 0) - (b.bitmap[at] ?? 0)) +
            Math.abs((a.bitmap[at + 1] ?? 0) - (b.bitmap[at + 1] ?? 0)) +
            Math.abs((a.bitmap[at + 2] ?? 0) - (b.bitmap[at + 2] ?? 0))

          if (difference > PIXEL_TOLERANCE) {
            isChanged = true
            break
          }
        }
      }

      if (isChanged) changed.push(row * columns + column)
    }
  }

  return changed
}

/**
 * Наблюдение за кадрами одного ожидания: see с каждым новым кадром отвечает, ждать ли дальше.
 * Первый кадр - точка отсчёта (снят до действия, в начале ожидания или тот, что модель видела
 * последним). area - где смотреть; animated - клетки, которые уже знаем как анимацию.
 */
export class SettleWatch {
  /** Клетки-анимации: известные заранее и найденные за это ожидание. */
  readonly animated: Set<number>
  /** Клетки, которые стали анимацией за это ожидание: их и помнить дальше. */
  readonly found = new Set<number>()
  private previous: Frame | null = null
  private readonly changingSince = new Map<number, number>()
  private readonly recent: Set<number>[] = []
  private lastChangeAt: number | null = null

  constructor(
    private readonly plan: SettlePlan,
    private readonly options: { area?: Area | undefined; animated?: Iterable<number> } = {},
  ) {
    this.animated = new Set(options.animated)
  }

  /** Была ли за ожидание перемена, кроме мелочи и анимации. */
  get hasChanged(): boolean {
    return this.lastChangeAt !== null
  }

  /** Новый кадр в момент at (мс от начала). Ответ - чем кончилось ожидание или null: ждать. */
  see(frame: Frame, at: number): SettleEnd | null {
    const previous = this.previous

    this.previous = frame

    if (previous) this.compare(previous, frame, at)

    return settleEnd(this.plan, this.lastChangeAt, at)
  }

  private compare(previous: Frame, frame: Frame, at: number): void {
    const cells = changedCells(previous, frame, this.options.area)
    // Другой размер кадра (дисплей поменялся) - перемена целиком.
    const isResized = cells[0] === -1
    const changed = new Set(cells)

    this.recent.push(changed)
    if (this.recent.length > RESTLESS_WINDOW) this.recent.shift()

    for (const cell of [...this.changingSince.keys()]) {
      if (!changed.has(cell)) this.changingSince.delete(cell)
    }

    for (const cell of changed) {
      if (!this.changingSince.has(cell)) this.changingSince.set(cell, at)

      const hits = this.recent.filter((one) => one.has(cell)).length
      const since = this.changingSince.get(cell) ?? at

      if (at - since >= ANIMATION_MS || hits >= RESTLESS_HITS) this.markAnimated(frame, cell)
    }

    const real = cells.filter((cell) => !this.animated.has(cell)).length

    if (isResized || real > NOISE_CELLS) this.lastChangeAt = at
  }

  private markAnimated(frame: Frame, cell: number): void {
    const { rowFrom, rowTo, columnFrom, columnTo } = cellRange(frame, this.options.area)
    const total = (rowTo - rowFrom) * (columnTo - columnFrom)

    if (this.animated.has(cell) || this.animated.size >= total * ANIMATED_SHARE_MAX) return

    this.animated.add(cell)
    this.found.add(cell)
  }
}
