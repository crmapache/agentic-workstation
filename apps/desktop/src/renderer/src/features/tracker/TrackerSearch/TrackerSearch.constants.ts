import { Lock, AlignLeft, ListChecks, MessageCircle } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

import type { TrackerSnippet } from '@shared/tracker-search'

/** Откуда кусок текста находки: значком того места карточки, где он стоит. */
export const SNIPPET_ICONS: Record<TrackerSnippet['place'], LucideIcon> = {
  subtitle: AlignLeft,
  obstacle: Lock,
  subtask: ListChecks,
  description: AlignLeft,
  comment: MessageCircle,
}
