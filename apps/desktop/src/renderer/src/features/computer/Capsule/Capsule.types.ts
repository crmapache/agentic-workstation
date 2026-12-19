import type { CapsuleView, CapsuleOwner, CapsuleAction } from '@shared/computer'

export type CapsuleOwnerProps = {
  provider: CapsuleOwner['provider']
  /** Имя проекта словами окна: у дома - его слово. */
  name: string
}

export type CapsuleMarkProps = { view: CapsuleView }

export type SecretAnswerProps = {
  /** Можно ли ответить «в этом чате» (ADR 0173). */
  remember: boolean
  onAnswer: (action: Extract<CapsuleAction, 'allowOnce' | 'allowChat' | 'deny'>) => void
}
