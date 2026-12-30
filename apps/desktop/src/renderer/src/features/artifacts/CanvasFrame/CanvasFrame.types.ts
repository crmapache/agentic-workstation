import type { RefObject } from 'react'

import type { ArtifactCard } from '@shared/artifacts'

import type { CanvasWidth } from '../../../state/artifacts.store'

export type CanvasFrameProps = {
  card: ArtifactCard
  /** Версия перед человеком: показанная или прежняя. */
  version: string
  width: CanvasWidth
  /** Холст перед человеком; false - он живёт спрятанным, пока человек в другом проекте. */
  isShown: boolean
}

/** Где человек остановился на холсте: какая из его страниц и докуда она прокручена. */
export type CanvasPlace = { page: string; x: number; y: number; hash: string }

export type CanvasPaneProps = Pick<CanvasFrameProps, 'card' | 'version'> & {
  /** Место общее у всех версий: листая их, видишь один и тот же кусок. */
  placeRef: RefObject<CanvasPlace>
  /** Эта версия перед человеком; false - прежняя, она ждёт под ней, пока новая не готова. */
  isCurrent: boolean
  onReady: (version: string) => void
}
