import { conversationLines } from '../send-gate/send-news'
import type { Rect } from './computer-geometry'

/**
 * Текст на экране для отправки сообщения людям (ADR 0240): поле с фокусом и переписка вокруг
 * него - через доступность macOS (ax-text.ts) и UI Automation Windows (uia-text.ts). Здесь -
 * общее без системы: вид поля, обход дерева в пределах и выбор переписки. Чистые функции -
 * держит тест.
 */

/**
 * Поле с фокусом: многострочное (area - поле сообщения в чатах и почте), однострочное (line -
 * поиск, адрес, имя), поле пароля (secure) или не поле.
 */
export type FieldKind = 'area' | 'line' | 'secure' | 'other'

/** Поле с фокусом и его текст; текста не отдаёт - null. */
export type FocusedText = { kind: FieldKind; text: string | null; app: string }

/** Чтение экрана для отправки: нет у системы - отправка на экране не идёт. */
export type ScreenText = {
  focused: () => FocusedText | null
  /** Переписка вокруг поля с фокусом строками, без самого поля; не прочесть - null. */
  conversation: () => string[] | null
}

/**
 * Пределы обхода: узлов и времени. Вызовы доступности идут в главном потоке IDE (из фонового
 * koffi Electron падает), поэтому обход не может длиться секундами.
 */
const WALK_LIMITS = { nodes: 1500, depth: 60, ms: 700 }

export type WalkLimits = typeof WALK_LIMITS

/**
 * Колонка переписки: место поля и высота окна. По ней отсеиваются соседние колонки - список чатов,
 * участники: у Telegram они лежат в окне вперемешку с лентой, без своего предка, а превью чужих
 * разговоров меняются сами.
 */
export type Column = { field: Rect; windowHeight: number }

/** Доля высоты окна, с которой узел сбоку от поля - соседняя колонка, а не кнопка или пузырь. */
const ASIDE_SHARE = 0.5

const isTall = (box: Rect, column: Column): boolean =>
  box.height >= column.windowHeight * ASIDE_SHARE

/** Высокий узел целиком левее или правее поля - соседняя колонка. */
const isAside = (box: Rect, column: Column): boolean =>
  isTall(box, column) &&
  (box.x + box.width <= column.field.x || box.x >= column.field.x + column.field.width)

/** Как обойти дерево системы: тексты узла, пропустить ли его, дети по одному. */
export type WalkOps<N> = {
  texts: (node: N) => string[]
  /** Узел - само поле с фокусом: его текст - черновик, а не переписка. */
  isSkipped: (node: N) => boolean
  /** Дети узла по очереди; visit вернул false - дальше не идти. Владеет детьми сама система. */
  forEachChild: (node: N, visit: (child: N) => boolean) => void
  /** Место узла на экране; не узнать - null. */
  boxOf: (node: N) => Rect | null
}

/**
 * Тексты поддерева в глубину, в пределах узлов, глубины и времени, без соседних колонок. Обход
 * упёрся в предел - часть текста не прочитана (isComplete: false), но прочитанное - то же начало
 * дерева, что и раньше.
 *
 * Внутри строки ленты текст, который уже сказал её предок, не повторяется: Telegram отдаёт текст
 * сообщения самой строкой, а вложенным узлом - только пока она на экране, и после прокрутки тот же
 * текст сходил бы за второе такое же сообщение. Место узла спрашивается только у детей высоких
 * узлов: в невысоком колонке взяться неоткуда, а каждый вопрос - вызов в чужое приложение.
 */
export const collectTexts = <N>(
  root: N,
  ops: WalkOps<N>,
  column: Column | null = null,
  limits: WalkLimits = WALK_LIMITS,
  now: () => number = Date.now,
): { lines: string[]; isComplete: boolean } => {
  const started = now()
  const texts: string[] = []
  let count = 0
  let isComplete = true

  /** said - что уже сказали предки внутри строки ленты; null - узел ещё может быть колонкой. */
  const visit = (node: N, depth: number, said: readonly string[] | null): boolean => {
    if (count >= limits.nodes || now() - started > limits.ms) {
      isComplete = false

      return false
    }

    count += 1

    if (ops.isSkipped(node)) return true

    const box = said === null && column && depth > 0 ? ops.boxOf(node) : null

    if (box && column && isAside(box, column)) return true

    const own = ops.texts(node).filter((text) => text && !said?.some((one) => one.includes(text)))

    texts.push(...own)

    if (depth >= limits.depth) return true

    const isRow = said !== null || (box !== null && column !== null && !isTall(box, column))
    const heard = isRow ? [...(said ?? []), ...own] : null
    let goOn = true

    ops.forEachChild(node, (child) => {
      goOn = visit(child, depth + 1, heard)

      return goOn
    })

    return goOn
  }

  visit(root, 0, null)

  return { lines: conversationLines(texts.join('\n')), isComplete }
}

/**
 * Доля высоты окна, с которой предок поля - уже переписка: колонка чата целиком, а список чатов
 * сбоку - нет (там превью чужих разговоров меняются сами).
 */
export const PANE_SHARE = 0.6

/**
 * Где переписка: первый предок поля не ниже PANE_SHARE высоты окна. heights - высоты предков от
 * поля вверх; не нашлось - последний (окно).
 */
export const paneIndex = (heights: readonly (number | null)[], windowHeight: number): number => {
  const found = heights.findIndex(
    (height) => height !== null && windowHeight > 0 && height >= windowHeight * PANE_SHARE,
  )

  return found === -1 ? Math.max(0, heights.length - 1) : found
}

/** Набран ли текст в многострочном поле с фокусом: Return там отправил бы его людям. */
export const isFilledArea = (field: FocusedText | null): boolean =>
  field?.kind === 'area' && (field.text ?? '').trim() !== ''
