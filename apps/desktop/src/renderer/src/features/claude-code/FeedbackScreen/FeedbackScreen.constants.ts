import type { LucideIcon } from 'lucide-react'
import { Bug, Hand, Lightbulb } from 'lucide-react'

import type { FeedbackKind } from '@shared/claude-feedback'

/** Значок вида обращения во вкладке: ошибка, идея, привет. */
export const KIND_ICONS: Record<FeedbackKind, LucideIcon> = {
  bug: Bug,
  idea: Lightbulb,
  hello: Hand,
}
