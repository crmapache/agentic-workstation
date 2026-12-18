import type { TrackerTaskWire } from '@agentic-workstation/remote-protocol/planning-wire-types'

/**
 * Куда задача попадает по сроку внимания относительно сегодня (по часам телефона): в работе -
 * отдельно и первой, дальше просрочено, сегодня, завтра, неделя вперёд, позже и без срока.
 */
export type TaskBucket = 'doing' | 'overdue' | 'today' | 'tomorrow' | 'week' | 'later' | 'none'

export type BucketGroup = { bucket: TaskBucket; tasks: TrackerTaskWire[] }

/** Плашка фильтра: проект IDE и сколько в нём открытых задач. */
export type ProjectChip = { projectKey: string; name: string; count: number }
