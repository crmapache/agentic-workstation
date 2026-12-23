import { it, expect, describe } from 'vitest'

import { articleDoc } from '../demo/article-doc.ts'
import { referenceDoc } from '../demo/reference-doc.ts'
import { linkDoc, tripDoc } from '../demo/sample-docs.ts'
import { weekDoc } from '../demo/week-doc.ts'
import { checkDocument } from './check.ts'
import { coverOf } from './cover.ts'
import { BLOCKS, isBlockType } from './registry.ts'

const inPage = (block: unknown, type: string) => ({
  title: 'T',
  blocks:
    isBlockType(type) && BLOCKS[type].place === 'top'
      ? [block]
      : [{ type: 'section', title: 'S', blocks: [block] }],
})
const problems = (value: unknown, stage: 'draft' | 'stored' = 'draft') => {
  const checked = checkDocument(value, stage)

  return checked.ok ? [] : checked.problems
}

describe('проверка страницы', () => {
  it.each(Object.keys(BLOCKS))('пример блока %s проходит свою же проверку', (type) => {
    const example = BLOCKS[type as keyof typeof BLOCKS].example

    expect(problems(inPage({ type, ...example }, type))).toEqual([])
  })

  it.each([
    ['витрина', referenceDoc],
    ['статья', articleDoc],
    ['отчёт', weekDoc],
    ['поездка', tripDoc],
    ['объяснение', linkDoc],
  ])('%s проходит', (_, doc) => {
    expect(problems(doc)).toEqual([])
  })

  it('каждый блок стоит в витрине', () => {
    const text = JSON.stringify([referenceDoc, articleDoc])

    expect(Object.keys(BLOCKS).filter((type) => !text.includes(`"type":"${type}"`))).toEqual([])
  })

  it('опечатка в имени блока - с подсказкой', () => {
    expect(problems(inPage({ type: 'colums', title: 'x' }, 'colums'))).toEqual([
      'blocks[0].blocks[0]: unknown type "colums", did you mean "columns"?',
    ])
  })

  it('лишнее поле и нехватка - с точным местом', () => {
    const [first] = problems(
      inPage({ type: 'callout', tone: 'good', title: 'x', body: 'y' }, 'callout'),
    )

    expect(first).toContain('blocks[0].blocks[0] (callout)')
    expect(
      problems(inPage({ type: 'callout', tone: 'good', title: 'x', body: 'y' }, 'callout')).join(),
    ).toContain('body')
  })

  it('ряды не сходятся с подписями', () => {
    const block = {
      type: 'lines',
      title: 'x',
      cats: ['a', 'b', 'c'],
      series: [{ name: 'n', values: [1, 2] }],
    }

    expect(problems(inPage(block, 'lines'))).toEqual([
      'blocks[0].blocks[0] (lines): series[0].values has 2 numbers, cats has 3',
    ])
  })

  it('блок не на своём месте', () => {
    expect(
      problems({
        title: 'T',
        blocks: [{ type: 'bars', title: 'x', items: [{ label: 'a', value: 1 }] }],
      }),
    ).toEqual(['blocks[0] (bars): goes inside a section, not between them'])
  })

  it('сохранённая страница не ссылается на файлы диска', () => {
    const page = inPage({ type: 'image', src: '/Users/me/a.png' }, 'image')

    expect(problems(page)).toEqual([])
    expect(problems(page, 'stored')).toEqual(['file is not in the artifact: /Users/me/a.png'])
  })

  it('обложка маленькая и без файлов', () => {
    const cover = coverOf(checkedDoc(referenceDoc))
    const text = JSON.stringify(cover)

    expect(text.length).toBeLessThan(7000)
    expect(text).not.toContain('demo:')
    expect(problems(cover)).toEqual([])
  })
})

const checkedDoc = (value: unknown) => {
  const checked = checkDocument(value, 'draft')
  if (!checked.ok) throw new Error(checked.problems.join('\n'))

  return checked.doc
}
