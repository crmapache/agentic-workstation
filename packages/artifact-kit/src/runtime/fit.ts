import { all } from './dom.ts'
import { board, facts } from './fit-grids.ts'
import {
  feet,
  heat,
  field,
  month,
  weeks,
  points,
  sankey,
  columns,
  sequence,
  waterfall,
} from './fit-labels.ts'
import { isOver, isSqueezed, isTextRoomy } from './fit-words.ts'
import { whenShown } from './shown.ts'

/**
 * Раскладки, для которых ширины колонки мало (ADR 0284, 0286): влезут ли схема в ряд и таблица целиком,
 * решают ещё и слова - их число, длина и язык. Поэтому они примеряют раскладку на месте, от просторной к
 * тесной, и берут первую, где ничего не вылезло и не сжато в столбик. Остальным блокам хватает
 * контейнерных запросов в стилях. Карточки в столбцы - fit-grids.ts, подписи рисунков - fit-labels.ts.
 */
const NODE_MIN = 132
/** Дорожки рядом с карточками друг под другом: уже - слова рвутся, шире - карточки пустые. */
const LANE_MIN = 216
const LANE_MAX = 380
/** Сколько строк таблицы примерять: дальше они такие же, а таблица бывает на пятьсот. */
const ROWS = 40

const isRoomy = (nodes: readonly HTMLElement[]) =>
  nodes.every(
    (node) =>
      node.clientWidth >= NODE_MIN &&
      all(node, 'b, :scope > span:not(.chip)').every((text) => isTextRoomy(text)),
  )

/** Два ряда змейкой: первый слева направо, второй обратно, поворот - стрелкой вниз. */
const snake = (path: readonly HTMLElement[]) => {
  const across = Math.ceil(path.length / 2)
  path[0]?.parentElement?.style.setProperty('--across', String(across))
  path.forEach((node, i) => {
    if (i < across) return
    node.style.gridArea = `2 / ${2 * across - i}`
    node.dataset.turn = i === across ? 'down' : 'back'
  })
}
const unsnake = (path: readonly HTMLElement[]) => {
  for (const node of path) {
    node.style.gridArea = ''
    delete node.dataset.turn
  }
}

/** Путь схемы: в ряд, змейкой в два ряда или столбцом. */
const layPath = (box: HTMLElement, path: readonly HTMLElement[]) => {
  unsnake(path)
  box.dataset.path = 'row'
  if (isRoomy(path)) return
  if (path.length > 3) {
    box.dataset.path = 'snake'
    snake(path)
    if (isRoomy(path)) return
    unsnake(path)
  }
  box.dataset.path = 'column'
}

/** Схема: сначала путь, потом дорожки рядом или друг под другом. */
const flow = (box: HTMLElement) => {
  const path = all(box, '.flow-path > .node')
  const lanes = all(box, '.lane')
  const nodes = all(box, '.lane > .node')

  layPath(box, path)
  if (!lanes.length) return

  const lay = (across: 'row' | 'column', inside: 'row' | 'column') => {
    box.dataset.lanes = across
    box.dataset.nodes = inside
  }
  const width = (box.clientWidth - 38 * (lanes.length - 1)) / lanes.length

  lay('row', 'row')
  if (isRoomy(nodes)) return
  lay('row', 'column')
  const isBeside =
    width >= LANE_MIN && nodes.every((node) => all(node, 'b').every((text) => isTextRoomy(text)))
  if (isBeside && width <= LANE_MAX) return
  lay('column', 'row')
  if (isRoomy(nodes)) return
  lay(isBeside ? 'row' : 'column', 'column')
}

/**
 * Таблица: целиком, целиком, но теснее, карточками или с прокруткой вбок. Карточками - где есть что
 * читать; ряды чисел во много столбцов сравнивают глазами по столбцу, им остаётся прокрутка с прибитым
 * первым столбцом.
 */
const table = (box: HTMLElement) => {
  const rows = all<HTMLTableRowElement>(box, 'tbody tr').slice(0, ROWS)
  const cells = rows.flatMap((row) => [...row.cells])
  for (const view of ['table', 'snug']) {
    box.dataset.view = view
    if (!isOver(box) && !cells.some((cell) => isSqueezed(cell, 12))) return
  }

  const others = cells.filter((cell) => cell.cellIndex > 0)
  const letters = others.reduce((sum, cell) => sum + (cell.textContent?.length ?? 0), 0)
  const isNumbers = (rows[0]?.cells.length ?? 0) > 4 && letters / (others.length || 1) < 9
  box.dataset.view = isNumbers ? 'scroll' : 'cards'
}

/** Плашка под выбранной вкладкой: ряд бывает в две строки, и место её - у самой кнопки. */
export const markTab = (row: HTMLElement) => {
  const here = row.querySelector<HTMLElement>('[aria-selected="true"]')
  const mark = row.querySelector<HTMLElement>('i')
  if (!here || !mark) return
  mark.style.width = `${here.offsetWidth}px`
  mark.style.height = `${here.offsetHeight}px`
  mark.style.translate = `${here.offsetLeft}px ${here.offsetTop}px`
}

/** Мельче браузер размеров не хранит: доля, не кратная этой, копилась бы от блока к блоку. */
const FINEST = 64

/**
 * Высоты плиток и блоков в них - целые. Доля пикселя у одного сдвигает всё ниже него, а буквы браузер
 * ставит на целый пиксель: значок и подпись рядом с ним расходились на глаз. Недостающую долю добавляет
 * отступ, а не заданная высота: закрыли ответ, отобрали строки, ушла страница в печать - плитка сожмётся
 * сама, без пустоты.
 */
const snap = (column: HTMLElement) => {
  const parts = [...column.children].filter((part) => part instanceof HTMLElement)
  for (const part of parts) part.style.paddingBottom = ''
  const sizes = parts.map((part) => {
    const { height, paddingBottom } = getComputedStyle(part)

    return { part, height: Number.parseFloat(height), padding: Number.parseFloat(paddingBottom) }
  })
  for (const { part, height, padding } of sizes) {
    const lack = Math.round((Math.ceil(height - 0.01) - height) * FINEST) / FINEST
    if (lack > 0) part.style.paddingBottom = `${padding + lack}px`
  }
}

type Fit = (box: HTMLElement) => void

/** На время примерки слова не переносятся: видно, влезло ли само слово. */
const byWords =
  (fit: Fit): Fit =>
  (box) => {
    box.classList.add('is-fitting')
    fit(box)
    box.classList.remove('is-fitting')
  }

/** Высоты - последними, изнутри наружу: их решают раскладки внутри. */
const LAYOUTS: readonly (readonly [selector: string, fit: Fit])[] = [
  ['.flow', byWords(flow)],
  ['.table-wrap', byWords(table)],
  ['.board', byWords(board)],
  ['.facts', byWords(facts)],
  ['.plot', byWords(columns)],
  ['.fall', byWords(waterfall)],
  ['.feet:not(.is-slots)', feet],
  ['.heat', byWords(heat)],
  ['.profile, .has-size', points],
  ['.matrix, .map', field],
  ['.month', month],
  ['.gantt', weeks],
  ['.sequence', byWords(sequence)],
  ['.sankey', sankey],
  ['.tab-row', markTab],
  ['.body, .prose', snap],
  ['main', snap],
]

/** Примерить один раз: страница только нарисована или это обложка, которая не меняет ширины. */
export const fitLayouts = (root: ParentNode) => {
  for (const [selector, fit] of LAYOUTS) all(root, selector).forEach(fit)
}

/**
 * Примерять при каждой новой ширине и когда доехал шрифт страницы. Обещание исполняется, когда страница
 * на экране стоит так, как останется: спрятанная окном не раскладывается и шрифта не просит.
 */
export const mountFit = (): Promise<void> => {
  for (const [selector, fit] of LAYOUTS) {
    const widths = new WeakMap<Element, number>()
    // Высоту меняет сама примерка: смотрим только на ширину, иначе ходили бы по кругу.
    const watch = new ResizeObserver((entries) => {
      for (const { target, contentRect } of entries) {
        // Ноль - окно страницу спрятало: по нулю не примеряем, вернётся она такой же.
        if (contentRect.width === 0 || widths.get(target) === contentRect.width) continue
        widths.set(target, contentRect.width)
        // Кадром позже: примерка меняет высоту соседей, и наблюдатель жаловался бы на круг.
        requestAnimationFrame(() => fit(target as HTMLElement))
      }
    })
    for (const box of all(document, selector)) watch.observe(box)
  }

  return new Promise((done) =>
    whenShown(() => {
      fitLayouts(document)
      void document.fonts.ready.then(() => {
        fitLayouts(document)
        done()
      })
    }),
  )
}
