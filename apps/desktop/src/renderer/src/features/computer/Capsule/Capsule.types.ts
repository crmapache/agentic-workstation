import type { ReactNode } from 'react'

import type { CapsuleView, CapsuleOwner, CapsuleAction } from '@shared/computer'

export type CapsuleOwnerProps = {
  provider: CapsuleOwner['provider']
  /** Имя проекта словами окна: у дома - его слово. */
  name: string
  /** Тихая подпись у правого края строки: через сколько ИИ начнёт сам (ADR 0322). */
  note?: ReactNode
}

export type StartsInProps = { startsAt: number }

export type CapsuleMarkProps = { view: CapsuleView }

export type PermitAnswerProps = {
  /** Капсула сжата: кнопки значками. */
  compact: boolean
  onAnswer: (action: Extract<CapsuleAction, 'start' | 'notNow'>) => void
}

export type SecretAnswerProps = {
  /** Можно ли ответить «в этом чате» (ADR 0173). */
  remember: boolean
  onAnswer: (action: Extract<CapsuleAction, 'allowOnce' | 'allowChat' | 'deny'>) => void
}
