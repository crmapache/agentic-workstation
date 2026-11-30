import { release } from 'node:os'

import { screen } from 'electron'
import type { BrowserWindow } from 'electron'

import type { WalkthroughPanelView } from '@shared/walkthrough'

import { IS_WINDOWS } from '../platform'
import { isOverlayInShots } from '../computer/capsule-capture'
import type { Display } from '../computer/computer-geometry'
import { withoutOverlay, createOverlayWindow } from '../computer/overlay-window'

/**
 * Размер пульта - ровно его окно, без прозрачных полей: поле ловило бы клики, предназначенные
 * приложению под ним. Как капсула внизу, только столбиком (ADR 0153): кнопки-значки md (30) в
 * поле по 6 и рамке по 1 - ширина 44.
 */
export const PANEL_WIDTH = 44

/**
 * Высота пульта: звонок кончился (одна клетка, как капсула ростом), звонок (состояние и трубка
 * через промежуток 4), инструменты под ними (промежуток, черта 1, промежуток, маркер, промежуток,
 * «стереть»). Пауза и микрофон - в капсуле (ADR 0150).
 */
const ENDED_HEIGHT = 44
const CALL_HEIGHT = 78
const TOOLS_HEIGHT = 73

/** Отступ пульта от правого края рабочей области дисплея. */
const PANEL_GAP = 12

const NONE: WalkthroughPanelView = { call: null, tools: null }

/** Высота окна пульта под то, что он показывает. */
export const panelHeight = (view: WalkthroughPanelView): number => {
  if (!view.call) return ENDED_HEIGHT

  return CALL_HEIGHT + (view.tools ? TOOLS_HEIGHT : 0)
}

/**
 * Пульт звонка с экраном (ADR 0135, 0138, 0140, 0153) у правого края экрана: что делает звонок,
 * трубка, маркер и «стереть»: человек обводит, подчёркивает или закрашивает и говорит, о чём
 * это. Накладное окно без фокуса (как капсула): клики доходят, клавиатуру у приложения оно не
 * забирает; из снимков исключено - модель пульта не видит.
 */
export class WalkthroughPanel {
  private window: BrowserWindow | null = null
  private view: WalkthroughPanelView = NONE

  private readonly isInShots = isOverlayInShots(IS_WINDOWS, release())

  constructor(private readonly rendererUrl: string | undefined) {}

  /** Что показывает пульт сейчас - его странице, когда она открылась. */
  current(): WalkthroughPanelView {
    return this.view
  }

  show(display: Display, view: WalkthroughPanelView): void {
    const window = this.window ?? this.create()

    this.view = view
    this.place(window, display, panelHeight(view))
    window.webContents.send('walkthrough:panelChanged', view)

    if (!window.isVisible()) window.showInactive()
  }

  hide(): void {
    this.view = NONE
    this.window?.hide()
  }

  /** Снимок без панели там, где система не исключает окно из захвата (старый Windows 10). */
  hiddenFromShot<T>(shoot: () => Promise<T>): Promise<T> {
    return withoutOverlay(this.window, this.isInShots, shoot)
  }

  destroy(): void {
    this.window?.destroy()
    this.window = null
  }

  private create(): BrowserWindow {
    const window = createOverlayWindow(this.rendererUrl, 'walkthrough-panel', {
      width: PANEL_WIDTH,
      height: CALL_HEIGHT,
    })

    window.on('closed', () => {
      this.window = null
    })
    this.window = window

    return window
  }

  /** У правого края рабочей области дисплея, посередине по высоте. */
  private place(window: BrowserWindow, display: Display, height: number): void {
    const area =
      screen.getAllDisplays().find((one) => one.id === display.id)?.workArea ?? display.bounds

    window.setBounds({
      x: Math.round(area.x + area.width - PANEL_WIDTH - PANEL_GAP),
      y: Math.round(area.y + (area.height - height) / 2),
      width: PANEL_WIDTH,
      height,
    })
  }
}
