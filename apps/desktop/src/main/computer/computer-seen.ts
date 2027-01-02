import { isSameDisplay } from './computer-geometry'
import type { Display, ShotFrame } from './computer-geometry'
import { INPUT_JITTER_MS, HAND_INPUT_SKEW_MS } from './computer.constants'
import type { Point } from './computer.types'
import { stackAt, isSameStack } from './screen-scene'
import type { Scene, ScreenWitness } from './screen-scene'

/**
 * Что известно об экране помимо картинки: когда был последний ввод (часы now), когда последний
 * ввод, меняющий экран (нажатие, клавиша, колесо; undefined - система не различает), и какие окна.
 */
export type Glance = {
  inputAt: number | null
  actedAt?: number | null | undefined
  scene: Scene | null
  /** Когда посмотрели (часы now): ввод, датированный раньше, был до этого взгляда. */
  lookedAt?: number | undefined
}

/**
 * Последний снимок разговора - то, что модель видела, когда называла точки (ADR 0129): кадр,
 * когда снят (Date.now), сколько к тому времени было пауз и отпусканий компьютера, и что было
 * на экране помимо картинки.
 */
export type Seen = Glance & { frame: ShotFrame; at: number; pauses: number; letGos: number }

/** Счётчики стола: паузы человека и сколько раз компьютер отпускали. */
export type DeskMarks = { pauses: number; letGos: number }

const NO_SHOT = 'You have no screenshot of the screen yet.'

const PAUSED_SINCE = 'The user paused you after your latest screenshot and then let you go on.'

const LAYOUT_CHANGED =
  'The displays changed after your latest screenshot (one was connected, removed or resized).'

const USER_INPUT =
  'The user used the computer after your latest screenshot and has let go of it. That is not a no: ' +
  'they agreed to this work, so go on with it.'

const WINDOWS_MOVED =
  'The windows where you aimed changed after your latest screenshot: one opened, closed, moved ' +
  'or came to the front.'

const FOCUS_MOVED =
  'Another window came to the front after your latest screenshot, and the keys would go there.'

/** Действие не сделано, и модель смотрит на экран заново - по свежему снимку в том же ответе. */
export const LOOK_AGAIN =
  'Nothing was done: this screenshot shows the screen now. Look at it and decide again.'

/** Для zoom: свежего снимка в его ответе нет. */
export const SHOOT_AGAIN = 'Take a new screenshot.'

/** Возраст снимка словами: секунды, минуты, часы. */
export const ageOf = (ms: number): string => {
  const seconds = Math.max(0, Math.round(ms / 1000))

  if (seconds < 90) return `${seconds} s`

  const minutes = Math.round(seconds / 60)

  return minutes < 90 ? `${minutes} min` : `${Math.round(minutes / 60)} h`
}

const brokeOff = (ms: number) =>
  `Your latest screenshot is ${ageOf(ms)} old and from before a break: you stopped using the ` +
  'computer, and the user may have used it since.'

/**
 * Что знает свидетель экрана прямо сейчас. Его сбой - не повод стоять: проверка экрана -
 * страховка поверх остальных, и без неё работают пауза, перерыв и expect.
 */
export const glance = (witness: ScreenWitness, now: number): Glance => {
  const read = <T>(what: string, ask: () => T | null): T | null => {
    try {
      return ask()
    } catch (error) {
      console.warn(`[computer] cannot read ${what}:`, error)

      return null
    }
  }
  const idle = read('the last input time', witness.idleMs)
  const { actedMs } = witness
  const acted = actedMs ? read('the last acting input time', actedMs) : undefined
  const at = (ms: number | null) => (ms === null ? null : now - ms)

  return {
    inputAt: at(idle),
    ...(acted === undefined ? {} : { actedAt: at(acted) }),
    scene: read('the windows', witness.scene),
    lookedAt: now,
  }
}

/** Сколько мс назад был последний ввод мыши и клавиатуры (и руки ИИ); не знаем - null. */
export const quietSince = ({ inputAt }: Glance, now: number): number | null =>
  inputAt === null ? null : now - inputAt

/**
 * Почему снимок не годится для действия, не глядя на экран: его нет, после него была пауза или
 * перерыв (человек мог работать сам), дисплей уже не тот. Годится - null.
 */
export const outdated = (
  seen: Seen | undefined,
  desk: DeskMarks,
  display: Display | undefined,
  now: number,
): string | null => {
  if (!seen) return NO_SHOT

  if (seen.pauses !== desk.pauses) return PAUSED_SINCE

  if (seen.letGos !== desk.letGos) return brokeOff(now - seen.at)

  return isSameDisplay(seen.frame.display, display) ? null : LAYOUT_CHANGED
}

/**
 * Сколько мс назад был последний ввод, который меняет экран: нажатие, клавиша, колесо. Система видов
 * ввода не различает (Windows) - любой. Не знаем - null.
 */
export const actedAgo = ({ inputAt, actedAt }: Glance, now: number): number | null => {
  const at = actedAt ?? inputAt

  return at === null ? null : now - at
}

/** Ввод позже того, что был при снимке, - больше сдвига часов. Не знаем одного из двух - нет. */
const isLater = (before: number | null, after: number | null): boolean =>
  before !== null && after !== null && after - before > INPUT_JITTER_MS

/**
 * Последний ввод - после снимка: система записала его позже, чем был ввод при снимке, и сам он
 * датирован не раньше снимка. Второе нужно руке ИИ: macOS записывает её нажатия и колесо с
 * опозданием до 0,4 с, а датирует их раньше настоящего на 0,06-0,44 с (замер ADR 0216). Снимок
 * после действия приходит быстрее этих 0,4 с, и свой клик, записанный уже после него, иначе
 * выглядел бы чужим - следующее действие отказывало. Свои события рука шлёт до снимка как минимум
 * за тишину ожидания (200 мс), поэтому датированное позже, чем за HAND_INPUT_SKEW_MS до снимка, -
 * чужое.
 */
const isAfterShot = (seen: Glance, before: number | null, after: number | null): boolean =>
  isLater(before, after) &&
  (seen.lookedAt === undefined || (after ?? 0) > seen.lookedAt - HAND_INPUT_SKEW_MS)

/**
 * Человек трогал мышь или клавиатуру после снимка: последний ввод позже того, что был при снимке.
 * Свои события рука шлёт до снимка после действия, так что после снимка ввод - чужой. Свидетель не
 * знает - false.
 */
export const isTouchedSince = (seen: Glance, now: Glance): boolean =>
  isAfterShot(seen, seen.inputAt, now.inputAt)

/**
 * Человек нажимал мышь, клавиши или крутил колесо после снимка - экран мог измениться. Просто
 * движение мыши снимок не старит (ADR 0138): человек водит курсором, пока слушает показ, а экран
 * стоит, и отказ стоил модели лишнего круга. Система не различает виды ввода (Windows) - считается
 * любой, как в isTouchedSince.
 */
export const isActedSince = (seen: Glance, now: Glance): boolean =>
  seen.actedAt !== undefined && now.actedAt !== undefined
    ? isAfterShot(seen, seen.actedAt, now.actedAt)
    : isTouchedSince(seen, now)

/**
 * Что поменялось на экране после снимка, прямо перед действием (ADR 0129, 0138): человек нажимал
 * мышь, клавиши или крутил колесо, и вокруг точек действия уже не та картинка (isSame, ADR 0322), -
 * или окна в точках действия (points), а у клавиатуры (точек нет) - окна перед ней. Ничего - null. Чего свидетель не знает, то не сверяется.
 */
export const changedSince = (
  seen: Seen,
  now: Glance,
  points: readonly Point[],
  isSame = false,
): string | null =>
  isActedSince(seen, now) && !isSame ? USER_INPUT : windowsChangedAt(seen, now, points)

/**
 * Только окна: в точках (points) или, без точек, перед клавиатурой. Метке показа Walkthrough
 * (ADR 0134) ввод человека не помеха - слушая, он двигает мышь, - а окно, уехавшее из-под неё,
 * помеха.
 */
export const windowsChangedAt = (
  seen: Glance,
  now: Glance,
  points: readonly Point[],
): string | null => {
  const before = seen.scene
  const after = now.scene

  if (!before || !after) return null

  if (points.length === 0) {
    return isSameStack(stackAt(before, null), stackAt(after, null)) ? null : FOCUS_MOVED
  }

  const isMoved = points.some(
    (point) => !isSameStack(stackAt(before, point), stackAt(after, point)),
  )

  return isMoved ? WINDOWS_MOVED : null
}
