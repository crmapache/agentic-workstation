import type { z } from 'zod'

import type { BlockInfo } from './block.ts'
import { CHART_BLOCKS } from './chart-blocks.ts'
import { CODE_BLOCKS } from './code-blocks.ts'
import { DATA_BLOCKS } from './data-blocks.ts'
import { LINK_BLOCKS } from './link-blocks.ts'
import { LIVE_BLOCKS, LAYOUT_BLOCKS } from './live-blocks.ts'
import { MEDIA_BLOCKS } from './media-blocks.ts'
import { NUMBER_BLOCKS } from './number-blocks.ts'
import { PLAN_BLOCKS } from './plan-blocks.ts'
import { TEXT_BLOCKS } from './text-blocks.ts'
import { TIME_BLOCKS } from './time-blocks.ts'

/** Все блоки страницы. Порядок - порядок справки. */
export const BLOCKS = {
  ...LAYOUT_BLOCKS,
  ...TEXT_BLOCKS,
  ...NUMBER_BLOCKS,
  ...TIME_BLOCKS,
  ...CHART_BLOCKS,
  ...DATA_BLOCKS,
  ...PLAN_BLOCKS,
  ...LINK_BLOCKS,
  ...MEDIA_BLOCKS,
  ...CODE_BLOCKS,
  ...LIVE_BLOCKS,
} satisfies Record<string, BlockInfo>

export type BlockType = keyof typeof BLOCKS

/** Блоки, внутри которых лежат другие. */
interface Nested {
  section: { blocks: Block[] }
  pair: { blocks: Block[] }
  tabs: { items: { name: string; blocks: Block[] }[] }
}

type Fields<Type extends BlockType> = z.infer<(typeof BLOCKS)[Type]['shape']>

export type BlockOf<Type extends BlockType> = { type: Type } & (Type extends keyof Nested
  ? Omit<Fields<Type>, keyof Nested[Type]> & Nested[Type]
  : Fields<Type>)

export type Block = { [Type in BlockType]: BlockOf<Type> }[BlockType]

export const isBlockType = (value: unknown): value is BlockType =>
  typeof value === 'string' && Object.hasOwn(BLOCKS, value)
