import { ThumbsUp, ThumbsDown } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

import type { InboxRating } from '@shared/inbox'

export const RATING_ICONS: Record<InboxRating, LucideIcon> = { up: ThumbsUp, down: ThumbsDown }
