import type { Rect } from './computer-geometry'
import type { Point } from './computer.types'

/**
 * Окно экрана так, как его видит оконная система: номер, лежит ли оно на уровне обычных окон
 * приложений или ниже (рабочий стол), а не над ними (строка меню, Dock, всплывающие панели, окна
 * «поверх всех»), и где оно в точках экрана. isKeyless - окно системы, которому клавиатура не идёт
 * никогда (ADR 0173): строка меню, значок записи экрана и курсор оконного сервера мака, баннеры
 * уведомлений. Нет поля - окно может забрать клавиатуру.
 */
export type SceneWindow = {
  id: number
  isOrdinary: boolean
  bounds: Rect
  isKeyless?: boolean | undefined
}

/** Окна экрана сверху вниз (ADR 0129): что стоит на экране, помимо картинки снимка. */
export type Scene = readonly SceneWindow[]

/**
 * Окно, как его отдаёт система, до отбора: чьё оно, видно ли его вообще и попадает ли оно на
 * снимок экрана (капсула и стрелка ИИ закрыты от захвата).
 */
export type RawWindow = SceneWindow & { pid: number; isShown: boolean; isCaptured: boolean }

/**
 * Что IDE знает об экране помимо снимка (ADR 0129). Ответ null - система не сказала, и сверять
 * этим нечем: проверка экрана - страховка, она не останавливает работу из-за своего сбоя.
 */
export type ScreenWitness = {
  /** Окна экрана сейчас. */
  scene: () => Scene | null
  /** Сколько мс назад был последний ввод мыши и клавиатуры - чей угодно, и руки ИИ тоже. */
  idleMs: () => number | null
  /**
   * То же, но только ввод, который меняет экран: нажатие мыши, клавиша, колесо (ADR 0138). Система
   * не различает виды ввода (Windows) - поля нет, и сверка берёт любой ввод.
   */
  actedMs?: (() => number | null) | undefined
}

/**
 * Окна для сверки: только видимые и не пустые, без своих окон, которых нет на снимке (капсула,
 * стрелка ИИ): стрелка ездит за рукой, и сверка видела бы перемену после каждого шага.
 */
export const sceneOf = (rows: readonly RawWindow[], ownPid: number): Scene =>
  rows
    .filter(
      (row) =>
        row.isShown &&
        row.bounds.width > 0 &&
        row.bounds.height > 0 &&
        !(row.pid === ownPid && !row.isCaptured),
    )
    .map(({ id, isOrdinary, bounds, isKeyless }) =>
      isKeyless ? { id, isOrdinary, bounds, isKeyless } : { id, isOrdinary, bounds },
    )

/**
 * Программы мака, окнам которых клавиатура не идёт никогда (ADR 0173): оконный сервер (строка
 * меню, значок записи экрана после каждого снимка, курсор) и Центр уведомлений (баннеры во весь
 * экран на своём слое). По имени файла программы: имя окна у Центра уведомлений локализовано.
 */
const KEYLESS_PROGRAMS = new Set(['WindowServer', 'NotificationCenter'])

/** Окно этой программы (полный путь, proc_pidpath) клавиатуру не берёт. Путь не узнать - берёт. */
export const isKeylessProgram = (path: string): boolean =>
  KEYLESS_PROGRAMS.has(path.slice(path.lastIndexOf('/') + 1))

const contains = ({ x, y, width, height }: Rect, point: Point): boolean =>
  point.x >= x && point.y >= y && point.x < x + width && point.y < y + height

/**
 * Окна сверху вниз до первого обычного: в точке (point) - то, во что уйдёт нажатие, и всё, что
 * над ним; без точки - окно, которому идёт клавиатура, и всё, что над ним, кроме окон, которым
 * клавиатура не идёт никогда (isKeyless, ADR 0173): значок записи экрана встаёт после каждого
 * снимка, а курсор оконного сервера ездит за мышью, и клавиши не уходили бы ни разу. Ниже первого
 * обычного окна ни клик, ни клавиатура не попадают, и перемены там не в счёт.
 */
export const stackAt = (scene: Scene, point: Point | null): SceneWindow[] => {
  const stack: SceneWindow[] = []

  for (const window of scene) {
    if (point ? !contains(window.bounds, point) : window.isKeyless) continue

    stack.push(window)

    if (window.isOrdinary) break
  }

  return stack
}

/**
 * Программы, чьи окна получат нажатие в точке или клавиатуру (point null): те же окна, что stackAt, но
 * по процессам и без повторов. Свои окна, закрытые от захвата (стрелка ИИ, капсула), - не в счёт.
 */
export const ownersAt = (
  rows: readonly RawWindow[],
  ownPid: number,
  point: Point | null,
): number[] => {
  const shown = new Map(rows.map((row) => [row.id, row.pid]))

  return [
    ...new Set(stackAt(sceneOf(rows, ownPid), point).flatMap(({ id }) => shown.get(id) ?? [])),
  ]
}

const isSameRect = (a: Rect, b: Rect): boolean =>
  a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height

/** Те же окна в том же порядке и на тех же местах. */
export const isSameStack = (a: readonly SceneWindow[], b: readonly SceneWindow[]): boolean =>
  a.length === b.length &&
  a.every((window, index) => {
    const other = b[index]

    return other !== undefined && other.id === window.id && isSameRect(other.bounds, window.bounds)
  })
