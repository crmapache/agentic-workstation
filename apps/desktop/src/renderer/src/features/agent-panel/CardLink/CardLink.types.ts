import type { ReactNode } from 'react'

import type { NumberedCard } from '@shared/tracker-card-numbers'

export type CardLinkProps = {
  card: NumberedCard
  /** Видимый текст: номер, как его написали. */
  children: ReactNode
}
