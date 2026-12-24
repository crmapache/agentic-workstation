import { BLOCKS } from '../schema/registry.ts'
import type { BlockType } from '../schema/registry.ts'
import { longOf } from './long.ts'
import { group, section } from './make.ts'
import type { Loose } from './make.ts'
import { INNER, shown, pairsOf } from './stress-doc.ts'

/** Каждый блок с подписями до предела схемы: во всю ширину, в половине и в узкой плитке. */
const long = (type: BlockType) => longOf(BLOCKS[type].shape, shown(type))

const page = (blocks: Loose[]) => ({
  title: 'Согласование договора с подрядчиком и сопровождение клиентов без ошибок',
  lead: 'Страница, на которой каждая подпись длинная: метки, имена, столбцы, суммы.',
  kind: 'report',
  lang: 'ru',
  blocks,
})

const heading = (title: string) => group(title, 'Каждый блок с длинными подписями.')

/** Три страницы, а не одна: столько блоков на одну не поместится. */
export const longDocs = {
  long: page([
    longOf(BLOCKS.stats.shape, shown('stats')),
    heading('Во всю ширину'),
    ...INNER.map((type) => section(type, 'full', long(type))),
  ]),
  'long-half': page([
    heading('По две плитки в ряд'),
    ...INNER.map((type) => section(type, 'half', long(type))),
  ]),
  'long-side': page([
    heading('Широкая и узкая рядом'),
    ...pairsOf(INNER).flatMap(([left, right]) =>
      left && right ? [section(right, 'main', long(right)), section(left, 'side', long(left))] : [],
    ),
  ]),
}
