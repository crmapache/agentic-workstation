import type { ComputerState } from '@shared/computer'

import type { AxScroll } from './ax-scroll'
import type { ComputerDesk } from './computer-desk'
import type { Display } from './computer-geometry'
import type { ComputerHand } from './computer-hand'
import type { Picture } from './computer-screen'
import type { Point } from './computer.types'
import type { FileGuard } from './file-guard'
import type { FrontReturn } from './front-window'
import type { KeyPort } from './key-target'
import type { ScreenWitness } from './screen-scene'

/**
 * Ответ инструмента: картинка экрана и что про неё знать. isRefusal - действие не сделано
 * проверкой (ADR 0119): модель получает и снимок, и отказ.
 */
export type ComputerAnswer = { picture: Picture; text: string; isRefusal?: boolean }

/**
 * Куда ложится метка показа Walkthrough (ADR 0134): дисплей последнего снимка и перевод его
 * пикселей в точки экрана, а снимок не годится - почему (refusal), словами для модели.
 */
export type Aim = { display: Display; toScreen: (pixel: Point) => Point } | { refusal: string }

/** Что агенту нужно от IDE: стол, рука, разрешения, капсула (пропускать клики сквозь себя). */
export type ComputerPort = {
  desk: ComputerDesk
  hand: ComputerHand
  access: () => ComputerState
  /**
   * Пропускать клики сквозь капсулу к приложению под ней. Только пока рука бьёт в точку под
   * капсулой (covers): всё остальное время её Pause и Stop ловят человека и посреди действия.
   */
  passThrough: (isOn: boolean) => void
  /** Лежит ли точка экрана под капсулой. */
  covers: (point: Point) => boolean
  /** Снять экран так, чтобы капсулы на снимке не было (старый Windows 10 её не исключает). */
  hiddenFromShot: <T>(shoot: () => Promise<T>) => Promise<T>
  /** Окна экрана и время последнего ввода: сверка экрана перед действием (ADR 0129). */
  witness: ScreenWitness
  /** Куда идёт клавиатура и как вернуть вперёд приложение: секрет хранилища (ADR 0173). */
  keys: KeyPort
  /** Окно, в котором был человек: после работы ИИ оно снова впереди (ADR 0322). */
  front: FrontReturn
  /** Файлы в проекте с замком (ADR 0302): окно выбора, вставка, перетаскивание. */
  files: FileGuard
  /** Прокрутка под точкой экрана (ax-scroll.ts, ADR 0216); не умеем - нет. */
  scrollAt?: ((point: Point) => AxScroll | null) | undefined
  /**
   * Разговор кончил работу, в которой брал компьютер, и человек после последнего снимка ИИ
   * компьютер не трогал: IDE возвращает его к чату (ADR 0130).
   */
  finished: (key: string) => void
  /**
   * Перед каждым действием (ADR 0134): показ Walkthrough ждёт, пока прозвучат слова модели перед
   * действием, и стирает метки - экран сейчас поменяется. Нет - действие идёт сразу.
   */
  beforeAct?: ((key: string, signal: AbortSignal) => Promise<void>) | undefined
}
