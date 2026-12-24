import type { ArtifactCard } from '@shared/artifacts'

export type PageFrameProps = {
  card: ArtifactCard
  /** Открыть с комментариями: номер просьбы. */
  commentsAsk: number
  /** Страница перед человеком; false - она живёт спрятанной, пока он в другом проекте. */
  isShown: boolean
}
