import { release } from 'node:os'

import type { BrowserWindow } from 'electron'

import { IS_WINDOWS } from '../platform'
import { isOverlayInShots } from './capsule-capture'
import { windowCoordinate } from './computer-geometry'
import type { PointerMark } from './computer-pointer'
import { POINTER_WINDOW_SIZE } from './computer.constants'
import type { Point } from './computer.types'
import { withoutOverlay, createOverlayWindow } from './overlay-window'

const HALF = POINTER_WINDOW_SIZE / 2

/**
 * Окно стрелки ИИ Computer Use (ADR 0079): маленький прозрачный квадрат, острие стрелки - в его
 * середине. Окно едет за рукой само (setPosition на каждом её шаге), страница не перерисовывается -
 * ей приходят только нажатия. Клики проходят сквозь него, из снимков экрана оно исключено.
 * Стрелка - украшение: окно, которое не встало в точку, не останавливает руку, сбой - в журнал.
 */
export class ComputerPointerWindow implements PointerMark {
  private window: BrowserWindow | null = null
  private presses = 0
  /** Стрелка должна быть видна: между show и hide. */
  private isWanted = false
  /** Прошлое рисование не удалось: журнал уже знает, следующее предупреждение - после удачи. */
  private isFailing = false

  private readonly isInShots = isOverlayInShots(IS_WINDOWS, release())

  constructor(private readonly rendererUrl: string | undefined) {}

  show(at: Point): void {
    this.isWanted = true
    this.drawn(() => this.place(this.window ?? this.create(), at))
  }

  moveTo(at: Point): void {
    const { window } = this

    if (window) this.drawn(() => this.place(window, at))
  }

  press(): void {
    this.presses += 1
    this.window?.webContents.send('computer:pointerPressed', this.presses)
  }

  hide(): void {
    this.isWanted = false
    this.window?.hide()
  }

  /** Снимок без стрелки там, где система не исключает её из захвата (старый Windows 10). */
  hiddenFromShot<T>(shoot: () => Promise<T>): Promise<T> {
    return withoutOverlay(this.window, this.isInShots, shoot)
  }

  destroy(): void {
    this.window?.destroy()
    this.window = null
  }

  private create(): BrowserWindow {
    const size = { width: POINTER_WINDOW_SIZE, height: POINTER_WINDOW_SIZE }
    // Выше капсулы: рука ведёт стрелку и над ней.
    const window = createOverlayWindow(this.rendererUrl, 'pointer', size, 1)

    // Нажатия руки бьют ровно под острие - в приложение под окном, а не в окно.
    window.setIgnoreMouseEvents(true)
    window.on('closed', () => {
      this.window = null
    })
    this.window = window

    return window
  }

  /**
   * Окно - в точку, потом на экран: оно не мелькает в прежнем месте. Не встало при show - встаёт
   * со следующим шагом руки.
   */
  private place(window: BrowserWindow, at: Point): void {
    window.setPosition(windowCoordinate(at.x - HALF), windowCoordinate(at.y - HALF))

    if (this.isWanted && !window.isVisible()) window.showInactive()
  }

  /** Окно стрелки не встало: одно предупреждение на сбой подряд, рука идёт дальше. */
  private drawn(draw: () => void): void {
    try {
      draw()
      this.isFailing = false
    } catch (error) {
      if (!this.isFailing) console.warn('[computer] the AI pointer window was not placed', error)

      this.isFailing = true
    }
  }
}
