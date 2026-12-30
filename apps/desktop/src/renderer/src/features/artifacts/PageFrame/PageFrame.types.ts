import type { ArtifactCard } from '@shared/artifacts'

export type PageFrameProps = {
  card: ArtifactCard
  /** Версия перед человеком: показанная или прежняя (ADR 0315). */
  version: string
  /** Открыть с комментариями: номер просьбы. */
  commentsAsk: number
  /** Страница перед человеком; false - она живёт спрятанной, пока он в другом проекте. */
  isShown: boolean
}
