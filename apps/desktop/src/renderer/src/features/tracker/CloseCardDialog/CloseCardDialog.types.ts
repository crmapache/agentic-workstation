import type { TrackerCard } from '@shared/tracker'

/** card - карточка, которую закрывают; onAnswer - закрыть вместе с подзадачами или оставить. */
export type CloseCardDialogProps = { card: TrackerCard; onAnswer: (closes: boolean) => void }
