import type { WalkthroughLit, WalkthroughStroke } from '@shared/walkthrough'

/** Затемнение с вырезами: размер окна и подсветки; leaving - последние, гаснут. */
export type SpotlightProps = {
  width: number
  height: number
  lit: WalkthroughLit[]
  leaving: boolean
}

/** Пометка человека: нарисованная или та, что он ведёт сейчас (live). */
export type StrokeShapeProps = { stroke: Pick<WalkthroughStroke, 'pen' | 'points'>; live?: boolean }
