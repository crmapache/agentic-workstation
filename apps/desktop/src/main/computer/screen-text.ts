import { conversationLines } from '../send-gate/send-news'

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

/** Как обойти дерево системы: тексты узла, пропустить ли его, дети по одному. */
export type WalkOps<N> = {
  texts: (node: N) => string[]
  /** Узел - само поле с фокусом: его текст - черновик, а не переписка. */
  isSkipped: (node: N) => boolean
  /** Дети узла по очереди; visit вернул false - дальше не идти. Владеет детьми сама система. */
  forEachChild: (node: N, visit: (child: N) => boolean) => void
}

/**
 * Тексты поддерева в глубину, в пределах узлов, глубины и времени. Обход упёрся в предел - часть
 * текста не прочитана (isComplete: false), но прочитанное - то же начало дерева, что и раньше.
 */
export const collectTexts = <N>(
  root: N,
  ops: WalkOps<N>,
  limits: WalkLimits = WALK_LIMITS,
  now: () => number = Date.now,
): { lines: string[]; isComplete: boolean } => {
  const started = now()
  const texts: string[] = []
  let count = 0
  let isComplete = true

  const visit = (node: N, depth: number): boolean => {
    if (count >= limits.nodes || now() - started > limits.ms) {
      isComplete = false

      return false
    }

    count += 1

    if (ops.isSkipped(node)) return true

    texts.push(...ops.texts(node))

    if (depth >= limits.depth) return true

    let goOn = true

    ops.forEachChild(node, (child) => {
      goOn = visit(child, depth + 1)

      return goOn
    })

    return goOn
  }

  visit(root, 0)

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
