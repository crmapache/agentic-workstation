import type { ArtifactFilter } from '../../../state/artifacts.store'

export const SHELF_FILTERS: readonly ArtifactFilter[] = ['all', 'private', 'public', 'trash']

/** Часы плитки «пишется»: секунда. */
export const WRITING_TICK_MS = 1000

/** «Today» над днём не должно пережить полночь. */
export const DAY_TICK_MS = 60_000
