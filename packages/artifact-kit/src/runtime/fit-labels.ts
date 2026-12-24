import { all } from './dom.ts'
import {
  show,
  nudge,
  isOver,
  linesIn,
  textBox,
  isSqueezed,
  isTouching,
  isWordOver,
  isTextRoomy,
} from './fit-words.ts'

/**
 * Подписи рисунков (ADR 0286). Место подписи на рисунке задают данные, а ширину - слова, поэтому на своей
 * ширине они примеряются: строкой, наклонно, через одну или списком под рисунком. Спрятанное имя
 * остаётся в подсказке своей точки.
 */
const SLOPE = Math.SQRT1_2
const LINE = 16
/** Имя длиннее на наклоне обрывается многоточием. */
const LONGEST = 116
/** Подписи короче - дни, часы, месяцы: их прореживают, а не наклоняют. */
const SHORT = 6

const setAll = (nodes: readonly HTMLElement[], step: number) =>
  nodes.forEach((node, i) => show(node, i % step === 0))

/** Показать каждую вторую, третью... - первый шаг, на котором соседние не касаются. */
const thin = (nodes: readonly HTMLElement[], boxOf: (node: HTMLElement) => DOMRect) => {
  const boxes = nodes.map(boxOf)
  const isApart = (step: number) =>
    boxes.every((box, i) => {
      const next = boxes[i + step]

      return i % step !== 0 || !next || !isTouching(box, next, 7)
    })
  let step = 1
  while (step < nodes.length && !isApart(step)) step++
  setAll(nodes, step)

  return step
}

/** Имена столбцов: в строку или две, короткие - через одно, длинные - наклонно. */
const names = (box: HTMLElement, cells: readonly HTMLElement[]) => {
  const texts = cells.map((cell) => cell.querySelector<HTMLElement>('em') ?? cell)
  const [first] = cells
  if (!first) return
  setAll(cells, 1)
  box.style.removeProperty('--foot')
  for (const view of ['flat', 'tight']) {
    box.dataset.names = view
    const lines = Math.max(...texts.map(linesIn))
    if (lines > 2 || texts.some(isWordOver)) continue
    if (lines > 1) box.style.setProperty('--foot', '50px')
    return
  }
  if (texts.every((text) => (text.textContent ?? '').length <= SHORT)) {
    box.dataset.names = 'thin'
    thin(cells, (cell) => textBox(cell.querySelector('em') ?? cell))
    return
  }

  const slot = first.getBoundingClientRect()
  // Имя первого столбца уходит влево до края листа, но не за него.
  const room = slot.left + slot.width / 2 - box.getBoundingClientRect().left + 10
  const rows = Math.min(3, Math.max(1, Math.floor((slot.width * SLOPE) / LINE)))
  const long = Math.min(LONGEST, Math.floor(room / SLOPE))
  box.style.setProperty('--long', `${long}px`)
  box.style.setProperty('--rows', String(rows))
  box.dataset.names = 'slant'
  setAll(cells, Math.ceil((LINE + 2) / SLOPE / slot.width))
  const widest = Math.max(...texts.map((text) => text.offsetWidth))
  const tall = Math.max(...texts.map((text) => text.offsetHeight))
  box.style.setProperty('--foot', `${Math.ceil((widest + tall) * SLOPE) + 10}px`)
}

/** Числа над столбцами: рядом не встали - остаются без единицы, потом только в подсказке и на оси. */
const totals = (box: HTMLElement, selector: string, views: readonly string[]) => {
  for (const view of [...views, 'off']) {
    box.dataset.totals = view
    if (view === 'off') return
    const boxes = all(box, selector).map(textBox)
    if (boxes.every((one, i) => !boxes[i + 1] || one.right + 3 < (boxes[i + 1]?.left ?? 0))) return
  }
}

export const columns = (plot: HTMLElement) => {
  names(plot, all(plot, '.cat'))
  totals(plot, '.total', ['full'])
}

export const waterfall = (chart: HTMLElement) => {
  names(chart, all(chart, '.is-slots span'))
  totals(chart, '.step b', ['full', 'bare'])
}

/** Подписи под осью: крайние не выходят за лист, соседние не касаются. */
export const feet = (row: HTMLElement) => {
  const cells = all(row, ':scope > span')
  const frame = row.closest('.figure')?.querySelector('figcaption')?.getBoundingClientRect()
  if (!frame || !cells.length) return
  for (const cell of cells) {
    cell.classList.remove('is-cut')
    cell.style.maxWidth = ''
    nudge(cell, frame)
  }
  const step = thin(cells, (cell) => cell.getBoundingClientRect())
  const slot = (row.clientWidth / Math.max(1, cells.length - 1)) * step
  // Имена длиной во фразу: лучше несколько оборванных, чем одно целое.
  let fair = Math.max(1, Math.ceil(LONGEST / (slot / step)))
  if (step <= fair && step < cells.length) return
  fair = Math.min(fair, Math.max(1, cells.length - 1))
  setAll(cells, fair)
  let edge = Number.NEGATIVE_INFINITY
  cells.forEach((cell, i) => {
    if (i % fair) return
    cell.classList.add('is-cut')
    cell.style.maxWidth = `${Math.floor((slot / step) * fair) - 10}px`
    nudge(cell, frame)
    // Крайняя сдвинута внутрь листа и заняла место соседней: ей остаётся то, что свободно.
    const free = cell.getBoundingClientRect().right - edge - 8
    if (free < cell.offsetWidth) cell.style.maxWidth = `${Math.floor(free)}px`
    nudge(cell, frame)
    show(cell, free > 40)
    if (free > 40) edge = cell.getBoundingClientRect().right
  })
}

/** Недели над сроками: молчат те, что под словом «сегодня», у края или вплотную к соседней. */
export const weeks = (box: HTMLElement) => {
  const frame = box.getBoundingClientRect()
  const today = box.querySelector(':scope > u em')?.getBoundingClientRect()
  const cells = all(box, '.gantt-head span')
  const kept = today ? [today] : []
  const step = thin(cells, (cell) => cell.getBoundingClientRect())
  cells.forEach((cell, i) => {
    const edges = cell.getBoundingClientRect()
    const isFree = edges.right <= frame.right && !kept.some((one) => isTouching(edges, one, 4))
    show(cell, i % step === 0 && isFree)
  })
}

export const heat = (box: HTMLElement) => {
  const cols = all(box, '.heat-col')
  setAll(cols, 1)
  for (const col of cols) col.style.maxWidth = ''
  box.dataset.names = 'flat'
  if (cols.every((col) => isTextRoomy(col) && linesIn(col) <= 3)) return
  box.dataset.names = 'thin'
  const { right } = box.getBoundingClientRect()
  for (const col of cols) {
    col.style.maxWidth = `${Math.floor(right - col.getBoundingClientRect().left)}px`
  }
  thin(cols, textBox)
}

/** Имена у точек: кому не хватило места, тот молчит - его имя покажет подсказка. Крайние важнее. */
export const points = (chart: HTMLElement) => {
  const frame = chart.closest('.figure')?.querySelector('figcaption')?.getBoundingClientRect()
  const marks = all(chart, ':is(.mark, .area-box i) > em')
  const last = marks.length - 1
  const kept: DOMRect[] = []
  if (!frame) return
  for (const i of new Set([0, last, ...marks.keys()])) {
    const mark = marks[i]
    if (!mark) continue
    nudge(mark, frame)
    const box = mark.getBoundingClientRect()
    const isFree = !kept.some((other) => isTouching(box, other))
    show(mark, isFree)
    if (isFree) kept.push(box)
  }
}

/** Имя угла квадрата уступает точкам: занят верх - встаёт у нижнего края. */
const clearZones = (box: HTMLElement) => {
  const points = all(box, 'i, i > em').map((node) => node.getBoundingClientRect())
  for (const zone of all(box, '.matrix-field > div')) {
    const isBusy = () => {
      const name = textBox(zone.firstElementChild ?? zone)

      return points.some((point) => point.width > 0 && isTouching(name, point, 2))
    }
    delete zone.dataset.at
    if (!isBusy()) continue
    zone.dataset.at = 'low'
    if (isBusy()) delete zone.dataset.at
  }
}

/** Имена на поле - или номера у точек и список под рисунком: у места на карте и у дела в квадрате имя одно. */
export const field = (box: HTMLElement) => {
  box.dataset.view = 'field'
  clearZones(box)
  const frame = box.getBoundingClientRect()
  const words = [...all(box, 'i > em, .place > .line'), ...all(box, '.matrix-field > div > span')]
  const boxes = words.map(textBox)
  const isClean = boxes.every(
    (one, i) =>
      one.left >= frame.left &&
      one.right <= frame.right &&
      !boxes.some((other, k) => k > i && isTouching(one, other, 2)),
  )
  if (isClean) return
  box.dataset.view = 'list'
  clearZones(box)
}

export const month = (box: HTMLElement) => {
  box.dataset.view = 'grid'
  if (box.clientWidth < 560 || all(box, 'em').some(isOver)) box.dataset.view = 'list'
}

export const sequence = (box: HTMLElement) => {
  box.dataset.view = 'lines'
  const words = [...all(box, '.actors .line'), ...all(box, '.talk p > span')]
  // Слово меряется по своей ячейке: сама подпись растягивается вместе с ним.
  const isRoomy = (node: HTMLElement) =>
    textBox(node).width + 8 <= (node.parentElement?.clientWidth ?? 0) && !isSqueezed(node, 9)
  if (!words.every(isRoomy)) box.dataset.view = 'list'
}

/** Потоки: имена стоят у своих полос, и рисунок растёт, пока соседние имена не разойдутся. */
export const sankey = (box: HTMLElement) => {
  const { height } = box.getBoundingClientRect()
  let need = 0
  for (const side of all(box, '.sankey-side')) {
    const middles = [...side.children].map((node) => {
      const { top, bottom } = node.getBoundingClientRect()

      return (top + bottom) / 2
    })
    const words = all(side, 'p').map((node) => node.getBoundingClientRect().height)
    middles.forEach((middle, i) => {
      const next = middles[i + 1]
      if (next === undefined) return
      // Середины полос стоят долями высоты: чем она больше, тем дальше они друг от друга.
      const part = (next - middle) / height
      need = Math.max(need, ((words[i] ?? 0) + (words[i + 1] ?? 0) + 12) / 2 / part)
    })
  }
  box.style.minHeight = `clamp(270px, ${Math.ceil(need)}px, 1200px)`
}
