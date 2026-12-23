import { BLOCKS } from '../schema/registry.ts'
import type { BlockType } from '../schema/registry.ts'

/** Заготовки витрины: раздел, группа, пример блока из схемы. */
export type Loose = Record<string, unknown> & { type: string }
export const section = (title: string, span: string, ...blocks: Loose[]): Loose => ({
  type: 'section',
  title,
  span,
  blocks,
})
export const group = (title: string, text: string): Loose => ({ type: 'group', title, text })
export const example = (type: BlockType, more: Record<string, unknown> = {}): Loose => ({
  type,
  ...(BLOCKS[type].example as Record<string, unknown>),
  ...more,
})
