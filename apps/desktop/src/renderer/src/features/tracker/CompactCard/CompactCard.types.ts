import type { TrackerCard } from '@shared/tracker'

export type CompactCardProps = { card: TrackerCard; groupId: string }

export type SubtaskCountProps = { card: TrackerCard; today: number }
