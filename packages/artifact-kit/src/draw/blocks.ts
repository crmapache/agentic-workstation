import type { Block, BlockOf, BlockType } from '../schema/registry.ts'
import { code, diff, schema, folders, endpoint, terminal } from './code.ts'
import { bars, heat, year, change, funnel, shares } from './compare-charts.ts'
import type { Draw } from './context.ts'
import { facts, plans, ranks, table, people, rating, options, features, proscons } from './data.ts'
import { each } from './html.ts'
import { faq, pair, tabs, buttons } from './live.ts'
import {
  map,
  link,
  audio,
  files,
  image,
  marks,
  video,
  screen,
  slider,
  gallery,
  swatches,
} from './media.ts'
import { donut, goals, rings, share, stats } from './numbers.ts'
import { tree, board, gantt, month, steps, matrix, diagram, sequence, timeline } from './plans.ts'
import { dots, flows, radar, treemap, waterfall } from './shape-charts.ts'
import {
  chat,
  lead,
  list,
  pull,
  text,
  notes,
  quote,
  terms,
  checks,
  callout,
  divider,
  formula,
  heading,
  summary,
} from './text.ts'
import { areas, lines, columns, profile } from './time-charts.ts'

/** Кто рисует какой блок. Раздел и группа - дело страницы (page.ts): им нужен их номер. */
type Drawn = Exclude<BlockType, 'section' | 'group'>
type Painters = { [Type in Drawn]: (block: BlockOf<Type>, d: Draw) => string }

const PAINT: Painters = {
  summary,
  pair: (block, d) => pair(block, d, drawBlocks),
  text,
  lead,
  heading,
  list,
  checks,
  terms,
  quote,
  pull,
  callout,
  chat,
  formula,
  divider,
  notes,
  stats,
  rings,
  goals,
  share,
  donut,
  lines,
  areas,
  columns,
  bars,
  change,
  shares,
  funnel,
  dots,
  radar,
  flows,
  waterfall,
  treemap,
  heat,
  year,
  profile,
  table,
  features,
  facts,
  people,
  rating,
  ranks,
  proscons,
  options,
  plans,
  steps,
  timeline,
  gantt,
  board,
  matrix,
  month,
  tree,
  sequence,
  diagram,
  image,
  gallery,
  slider,
  marks,
  screen,
  video,
  audio,
  map,
  swatches,
  link,
  files,
  code,
  diff,
  terminal,
  folders,
  endpoint,
  schema,
  tabs: (block, d) => tabs(block, d, drawBlocks),
  faq,
  buttons,
}

export const drawBlock = (block: Block, d: Draw): string => {
  if (block.type === 'section' || block.type === 'group') return ''
  // Блок и его художник - одна пара по type; TypeScript связь по ключу объединения не выводит.
  const paint = PAINT[block.type] as (one: Block, draw: Draw) => string

  return paint(block, d)
}

export function drawBlocks(blocks: readonly Block[], d: Draw): string {
  return each(blocks, (block) => drawBlock(block, d))
}
