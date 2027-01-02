import { KeyRound, MousePointer2, MessageCircleQuestionMark } from 'lucide-react'

import { Spinner } from '@agentic-workstation/ui/Spinner'

import type { CapsuleMarkProps } from '../Capsule.types'
import styles from './CapsuleMark.module.scss'

/**
 * Знак состояния у строки капсулы: просьба об экране (ADR 0322) - вопрос, мышь взял человек - стрелка,
 * вопрос хранилища - ключ (ADR 0173), ждёт человека - вопрос (ADR
 * 0159), действует - крутится, думает - тёплая точка, пауза - серая.
 */
export const CapsuleMark = ({ view }: CapsuleMarkProps) => (
  <span className={styles.mark} aria-hidden>
    {view.secret ? (
      <KeyRound className={styles.askIcon} />
    ) : view.ask || view.permit ? (
      <MessageCircleQuestionMark className={styles.askIcon} />
    ) : view.state === 'held' ? (
      <MousePointer2 className={styles.handIcon} />
    ) : view.state === 'working' ? (
      <Spinner size="sm" tone="warning" />
    ) : (
      <span className={view.state === 'paused' ? styles.dotPaused : styles.dot} />
    )}
  </span>
)
