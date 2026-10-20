import type { RunSummary } from '@shared/claude-scenario-runs'

/** Пустой список идущих - одним массивом: новый на каждый кадр будил бы всех, кто от него считает. */
export const NO_RUNS: readonly RunSummary[] = []

/**
 * Как часто шапка перечитывает часы: сумма «сегодня» и счётчик часов меняются в полночь и с
 * приходом хаба, а не каждую секунду.
 */
export const HUB_TICK_MS = 60_000
