import type { TrackerPlaceWire } from '@agentic-workstation/remote-protocol/planning-wire-types'

/** Где карточка на доске: «Main · Dec 21 - 27»; у канбана частей нет - только лист (ADR 0289). */
export const placeLine = (place: TrackerPlaceWire): string =>
  [place.project, place.flow].filter(Boolean).join(' · ')
