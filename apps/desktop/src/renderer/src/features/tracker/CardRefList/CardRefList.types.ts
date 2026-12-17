import type { TrackerCardRef } from '@shared/tracker'

/** Связанные карточки списком: кого карточка ждёт или кто ждёт её (ADR 0230). */
export type CardRefListProps = { refs: readonly TrackerCardRef[] }
