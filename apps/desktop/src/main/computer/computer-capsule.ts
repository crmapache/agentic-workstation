import { release } from 'node:os'

import { screen } from 'electron'
import type { BrowserWindow } from 'electron'

import type { CapsuleView } from '@shared/computer'

import { IS_WINDOWS } from '../platform'
import { isOverlayInShots } from './capsule-capture'
import {
  CAPSULE_WIDTH,
  CAPSULE_HEIGHT,
  CAPSULE_ASK_WIDTH,
  CAPSULE_BOTTOM_GAP,
  CAPSULE_SECRET_WIDTH,
  CAPSULE_COMPACT_WIDTH,
} from './computer.constants'
import type { Point } from './computer.types'
import { showOverlay, withoutOverlay, createOverlayWindow } from './overlay-window'

/** Ширина окна - по тому, что в капсуле: работа, вопрос словами или просьба без ответа (ADR 0322). */
const widthOf = ({ permit, secret }: CapsuleView): number => {
  if (permit) return permit.isCompact ? CAPSULE_COMPACT_WIDTH : CAPSULE_ASK_WIDTH

  return secret ? CAPSULE_SECRET_WIDTH : CAPSULE_WIDTH
}

/**
 * Капсула внизу по центру экрана (ADR 0057, 0058), пока ИИ занимает экран (ADR 0253): чья это
 * работа, что он делает, пауза и остановка. Накладное окно поверх всех без фокуса (createOverlayWindow), из снимков
 * экрана исключено.
 */
export class ComputerCapsule {
  private window: BrowserWindow | null = null
  private current: CapsuleView | null = null

  private readonly isInShots = isOverlayInShots(IS_WINDOWS, release())

  constructor(private readonly rendererUrl: string | undefined) {}

  /** Что показывает капсула сейчас - её страница спрашивает при загрузке. */
  view(): CapsuleView | null {
    return this.current
  }

  show(view: CapsuleView | null): void {
    this.current = view

    if (!view) {
      // Страница пустеет вместе с окном: капсула встаёт часто (ADR 0253), и прошлая работа - чужой
      // проект или старая фраза - не должна мелькнуть в первом кадре следующей.
      this.window?.webContents.send('computer:capsuleChanged', null)
      this.window?.hide()

      return
    }

    const window = this.window ?? this.create()

    this.place(window, widthOf(view))
    window.webContents.send('computer:capsuleChanged', view)

    showOverlay(window)
  }

  /**
   * Снимок без капсулы там, где система не умеет исключить её из захвата (старый Windows 10):
   * капсула прозрачна на время снимка. Где умеет - снимок как есть.
   */
  hiddenFromShot<T>(shoot: () => Promise<T>): Promise<T> {
    return withoutOverlay(this.window, this.isInShots, shoot)
  }

  /** Рука бьёт в точку под капсулой: её клики проходят сквозь капсулу к приложению под ней. */
  passThrough(isOn: boolean): void {
    this.window?.setIgnoreMouseEvents(isOn)
  }

  /** Лежит ли точка экрана (точки Electron, как у руки) под видимой капсулой. */
  covers(point: Point): boolean {
    if (!this.window?.isVisible()) return false

    const { x, y, width, height } = this.window.getBounds()

    return point.x >= x && point.x < x + width && point.y >= y && point.y < y + height
  }

  /** Мышь человека на капсуле: он сейчас нажмёт (ADR 0322). */
  isHovered(): boolean {
    return this.covers(screen.getCursorScreenPoint())
  }

  destroy(): void {
    this.window?.destroy()
    this.window = null
  }

  private create(): BrowserWindow {
    const window = createOverlayWindow(this.rendererUrl, 'capsule', {
      width: CAPSULE_WIDTH,
      height: CAPSULE_HEIGHT,
    })

    window.on('closed', () => {
      this.window = null
    })
    this.window = window

    return window
  }

  /**
   * Внизу по центру дисплея, где сейчас мышь: там же работает и ИИ.
   */
  private place(window: BrowserWindow, width: number): void {
    const { workArea } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())

    window.setBounds({
      x: Math.round(workArea.x + (workArea.width - width) / 2),
      y: Math.round(workArea.y + workArea.height - CAPSULE_HEIGHT - CAPSULE_BOTTOM_GAP),
      width,
      height: CAPSULE_HEIGHT,
    })
  }
}
