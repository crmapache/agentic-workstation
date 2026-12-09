import type { CapsuleAction } from '@shared/computer'

export type SecretAnswerProps = {
  /** Можно ли ответить «в этом чате» (ADR 0173). */
  remember: boolean
  onAnswer: (action: Extract<CapsuleAction, 'allowOnce' | 'allowChat' | 'deny'>) => void
}
