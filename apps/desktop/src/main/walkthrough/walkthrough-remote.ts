import type {
  WalkthroughTools,
  WalkthroughPanelCall,
  WalkthroughPanelView,
} from '@shared/walkthrough'

import type { Display } from '../computer/computer-geometry'
import type { Timer } from '../voice/call/utterances'

/** Сколько пульт пишет «Call ended», прежде чем уйти. */
export const ENDED_SHOWN_MS = 2500

export type RemotePorts = {
  /** Окно пульта у правого края дисплея (WalkthroughPanel). */
  panel: { show: (display: Display, view: WalkthroughPanelView) => void; hide: () => void }
  /** Дисплей под мышью: туда человек ушёл из IDE, там и встаёт пульт без показа. */
  displayAtCursor: () => Display | null
  timer: Timer
}

/**
 * Пульт звонка сбоку экрана (ADR 0140): звонок с экраном виден человеку и вне IDE - что он делает
 * и трубка (пауза и микрофон - в капсуле внизу, ADR 0150). Пульт стоит, пока идёт показ (тогда
 * ниже маркер и «стереть») или пока окно IDE не в фокусе; внутри IDE звонок видно в поле ввода.
 * Кончился звонок, пока пульт на экране, - пульт ещё ENDED_SHOWN_MS пишет об этом: молча
 * пропавший пульт человек не заметил бы.
 *
 * Сцена показа говорит с пультом тем же видом, каким говорила с окном панели: show - показ идёт на
 * этом дисплее с такими инструментами, hide - показа нет.
 */
export class WalkthroughRemote {
  private call: WalkthroughPanelCall | null = null
  private tools: { display: Display; view: WalkthroughTools } | null = null
  private isAway = false
  private stopEnded: (() => void) | null = null
  /** Где стоит пульт, пока он виден: без показа он не переезжает за мышью. */
  private display: Display | null = null

  constructor(private readonly ports: RemotePorts) {}

  /**
   * Пульт стоит со звонком: идёт показ или человек вне IDE. Тогда и капсула звонка внизу - его
   * пауза и микрофон (ADR 0150).
   */
  get isUp(): boolean {
    return this.call !== null && (this.tools !== null || this.isAway)
  }

  /** Что показывает пульт сейчас: звонок null - он кончился, пульт пишет об этом. */
  view(): WalkthroughPanelView {
    if (this.stopEnded) return { call: null, tools: null }

    return { call: this.call, tools: this.tools?.view ?? null }
  }

  /** Звонок с экраном поменялся (что делает) или начался. */
  callChanged(call: WalkthroughPanelCall): void {
    this.stopEnded?.()
    this.stopEnded = null
    this.call = call
    this.render()
  }

  /** Звонок кончился: был пульт на экране - он скажет об этом, потом уйдёт. */
  callEnded(): void {
    const wasVisible = this.isVisible()

    this.call = null
    this.tools = null

    if (wasVisible && !this.stopEnded) {
      this.stopEnded = this.ports.timer(() => {
        this.stopEnded = null
        this.render()
      }, ENDED_SHOWN_MS)
    }

    this.render()
  }

  /** Окно IDE ушло из фокуса (true) или вернулось в него. */
  away(isAway: boolean): void {
    if (this.isAway === isAway) return

    this.isAway = isAway
    this.render()
  }

  /** Показ идёт на этом дисплее с такими инструментами человека (WalkthroughStage). */
  show(display: Display, tools: WalkthroughTools): void {
    this.tools = { display, view: tools }
    this.render()
  }

  /** Показа нет: инструменты уходят, пульт - если IDE перед человеком. */
  hide(): void {
    if (!this.tools) return

    this.tools = null
    this.render()
  }

  private isVisible(): boolean {
    return this.stopEnded !== null || this.isUp
  }

  private render(): void {
    if (!this.isVisible()) {
      this.display = null
      this.ports.panel.hide()

      return
    }

    const display = this.tools?.display ?? this.display ?? this.ports.displayAtCursor()

    this.display = display
    if (display) this.ports.panel.show(display, this.view())
  }
}
