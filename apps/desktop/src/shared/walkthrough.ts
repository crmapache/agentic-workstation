import type { ConnectorAvailability } from './connector-availability'
import { isAvailableIn } from './connector-availability'
import type { ConnectorKind } from './connectors'
import type { VoiceCallState } from './voice'

/**
 * Walkthrough (ADR 0134, 0135, 0140): показ на экране внутри голосового звонка - по просьбе
 * человека, когда в проекте готов этот коннектор. Модель говорит звонком (ADR 0104),
 * смотрит и действует Computer Use (ADR 0057), а куда смотреть - подсвечивает, затемняя всё
 * остальное в прозрачном окне поверх экрана; человек отвечает голосом и своими пометками. Общие
 * типы окна IDE, окна меток, панели инструментов и главного процесса.
 */

/** Имя сервера Walkthrough: тип в начале - правило коннекторов (ADR 0028). */
export const WALKTHROUGH_SERVER_NAME = 'walkthrough'

/** Без чего показа нет: смотрит и действует Computer Use, страницу читает Browser. */
export const WALKTHROUGH_NEEDS = ['computer', 'browser'] as const satisfies readonly ConnectorKind[]

export type WalkthroughNeed = (typeof WALKTHROUGH_NEEDS)[number]

/** Коннектор так, как его видит проверка готовности: и реестр главного процесса, и окно. */
type ConnectorLike = { kind: ConnectorKind; enabled: boolean; availability: ConnectorAvailability }

/**
 * Чего не хватает показу: Computer Use и Browser должны быть добавлены и включены, а в проекте
 * (projectPath) - ещё и видны в нём. Проекта нет - только добавлены и включены (каталог). Пусто -
 * готов.
 */
export const walkthroughMissing = (
  connectors: readonly ConnectorLike[],
  projectPath: string | null,
): WalkthroughNeed[] =>
  WALKTHROUGH_NEEDS.filter(
    (need) =>
      !connectors.some(
        (connector) =>
          connector.kind === need &&
          connector.enabled &&
          (projectPath === null || isAvailableIn(connector.availability, projectPath)),
      ),
  )

/**
 * Готов ли показ в проекте: сам Walkthrough добавлен, включён и виден в нём, и всё, без чего
 * его нет, - тоже. Так решают и шлюз (отдать ли сервер процессу), и звонок (может ли он
 * показывать на экране), и подсказка кнопки звонка в поле ввода.
 */
export const isWalkthroughReady = (
  connectors: readonly ConnectorLike[],
  projectPath: string,
): boolean =>
  connectors.some(
    (connector) =>
      connector.kind === 'walkthrough' &&
      connector.enabled &&
      isAvailableIn(connector.availability, projectPath),
  ) && walkthroughMissing(connectors, projectPath).length === 0

/** Точка окна меток в его точках (DIP), от левого верхнего угла окна. */
export type MarkPoint = { x: number; y: number }

export type MarkBox = { x: number; y: number; width: number; height: number }

/**
 * Инструмент человека в показе (ADR 0135, 0138): один маркер от руки - обвести, подчеркнуть или
 * закрасить он решает сам, отдельных кругов и стрелок нет. Берёт его на панели сбоку экрана,
 * рисует поверх и говорит, о чём это, - модель видит пометки инструментом user_marks.
 */
export const WALKTHROUGH_PENS = ['marker'] as const

export type WalkthroughPen = (typeof WALKTHROUGH_PENS)[number]

export const isWalkthroughPen = (value: unknown): value is WalkthroughPen =>
  typeof value === 'string' && (WALKTHROUGH_PENS as readonly string[]).includes(value)

/**
 * Подсветка модели (ADR 0135): вырез в затемнении экрана. slot - место выреза по порядку: новая
 * подсветка вместо прежней встаёт в тот же слот, и вырез переезжает к ней плавно, а не мигает.
 * box - подсвеченное, pad - поле выреза вокруг него, одно на все стороны (ADR 0246): IDE
 * подгоняет рамку модели к содержимому экрана и сжимает поле, чтобы кайма не легла на соседа.
 */
export type WalkthroughLit = { slot: number; box: MarkBox; pad: number }

/**
 * Пометка человека: у обводки - путь руки, у подчёркивания и стрелки - начало и конец (у стрелки
 * конец - острие). id растёт с каждой пометкой.
 */
export type WalkthroughStroke = { id: number; pen: WalkthroughPen; points: MarkPoint[] }

/**
 * Что рисует окно меток сейчас, в точках окна: подсветки модели, пометки человека и инструмент у
 * него в руке - тогда окно ловит мышь и рисует им, иначе мышь проходит насквозь.
 */
export type WalkthroughMarksView = {
  width: number
  height: number
  lit: WalkthroughLit[]
  strokes: WalkthroughStroke[]
  pen: WalkthroughPen | null
}

/** Инструменты человека в показе: что у него в руке и есть ли что стереть. */
export type WalkthroughTools = { pen: WalkthroughPen | null; hasStrokes: boolean }

/** Звонок на пульте: что он делает сейчас и каким инструментом. */
export type WalkthroughPanelCall = { state: VoiceCallState; tool: string | null }

/**
 * Пульт звонка сбоку экрана (ADR 0140, 0150): что делает звонок и трубка; call null - звонок
 * только что кончился, пульт пишет об этом и уходит. Пока идёт показ (tools), ниже - маркер и
 * «стереть».
 */
export type WalkthroughPanelView = {
  call: WalkthroughPanelCall | null
  tools: WalkthroughTools | null
}

/** Сколько точек одной пометки окно меток шлёт главному процессу, не больше. */
export const STROKE_POINTS_MAX = 2000
