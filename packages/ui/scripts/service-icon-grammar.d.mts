import type { ServiceIconNode } from '../src/components/ServiceIcon/ServiceIcon.types'

/** Что в рисунке не по правилам набора; пусто - рисунок годится. */
export const grammarProblems: (nodes: readonly ServiceIconNode[]) => string[]
