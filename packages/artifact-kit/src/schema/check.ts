import type { z } from 'zod'

import { head } from './document.ts'
import type { ArtifactDoc } from './document.ts'
import { filesOf } from './files.ts'
import { LINK, ASSET } from './plain.ts'
import { BLOCKS, isBlockType } from './registry.ts'
import type { Block, BlockType } from './registry.ts'
import { problemsOf } from './sense.ts'

/**
 * Проверка страницы. Отказ читает агент, поэтому каждая строка говорит, где и что не так, и как
 * правильно: «blocks[2].blocks[0] (lines): series[1].values has 5 numbers, cats has 6».
 */
export type Checked = { ok: true; doc: ArtifactDoc } | { ok: false; problems: string[] }

/** draft - файлы ещё путями на диске; stored - уже внутри артефакта, иного на странице не бывает. */
export type Stage = 'draft' | 'stored'

const MOST = 25

const pathOf = (path: readonly PropertyKey[]) =>
  path.reduce<string>(
    (text, part) =>
      typeof part === 'number'
        ? `${text}[${part}]`
        : text
          ? `${text}.${String(part)}`
          : String(part),
    '',
  )

const issuesOf = (error: z.ZodError, at: string) =>
  error.issues.map((issue) => {
    const where = pathOf(issue.path)

    return `${at}${where ? `${at ? ' ' : ''}${where}` : ''}: ${issue.message}`
  })

/** Ближайшее по буквам имя: опечатка в type - самая частая ошибка. */
const closest = (word: string): BlockType | null => {
  const names = Object.keys(BLOCKS).filter(isBlockType)
  const far = (a: string, b: string) => {
    const row = Array.from({ length: b.length + 1 }, (_, i) => i)
    for (let i = 1; i <= a.length; i++) {
      let left = i - 1
      row[0] = i
      for (let j = 1; j <= b.length; j++) {
        const up = row[j] ?? 0
        row[j] = Math.min(up + 1, (row[j - 1] ?? 0) + 1, left + (a[i - 1] === b[j - 1] ? 0 : 1))
        left = up
      }
    }

    return row[b.length] ?? 99
  }
  const best = names
    .map((name) => ({ name, far: far(word, name) }))
    .sort((a, b) => a.far - b.far)[0]

  return best && best.far <= 3 ? best.name : null
}

const listsOf = (block: Block): { at: string; blocks: unknown[] }[] => {
  if (block.type === 'section' || block.type === 'pair')
    return [{ at: 'blocks', blocks: block.blocks }]
  if (block.type === 'tabs') {
    return block.items.map((item, i) => ({ at: `items[${i}].blocks`, blocks: item.blocks }))
  }

  return []
}

/** Где идут блоки: сеткой сверху, внутри раздела или подряд в статье, где место есть любому. */
type Where = 'top' | 'inside' | 'article'

const walk = (blocks: unknown[], at: string, where: Where, depth: number): string[] =>
  blocks.flatMap((value, i) => {
    const here = `${at}[${i}]`
    if (typeof value !== 'object' || value === null)
      return [`${here}: must be an object with "type"`]
    const { type, ...fields } = value as Record<string, unknown>
    if (!isBlockType(type)) {
      const hint = typeof type === 'string' ? closest(type) : null

      return [
        `${here}: unknown type ${JSON.stringify(type)}${hint ? `, did you mean "${hint}"?` : ''}`,
      ]
    }
    const info = BLOCKS[type]
    const name = `${here} (${type})`
    if (where === 'top' && info.place === 'inside') {
      return [`${name}: goes inside a section, not between them`]
    }
    if (where === 'inside' && info.place === 'top')
      return [`${name}: goes only at the top level of the page`]
    const parsed = info.shape.safeParse(fields)
    if (!parsed.success) return issuesOf(parsed.error, name)
    if (depth > 4) return [`${name}: too deep, at most four levels of blocks`]
    const block = { type, ...parsed.data } as Block

    return [
      ...problemsOf(block).map((problem) => `${name}: ${problem}`),
      ...listsOf(block).flatMap((list) =>
        walk(list.blocks, `${here}.${list.at}`, 'inside', depth + 1),
      ),
    ]
  })

export const checkDocument = (value: unknown, stage: Stage): Checked => {
  const parsed = head.safeParse(value)
  if (!parsed.success) return { ok: false, problems: issuesOf(parsed.error, '').slice(0, MOST) }
  // У статьи всё - один текст: разделы и блоки идут подряд, и любой блок может стоять сверху.
  const isArticle = parsed.data.kind === 'article'
  const problems = walk(parsed.data.blocks, 'blocks', isArticle ? 'article' : 'top', 0)
  if (isArticle) problems.push(...articleProblems(parsed.data.blocks))
  if (problems.length) {
    const rest = problems.length - MOST

    return {
      ok: false,
      problems: rest > 0 ? [...problems.slice(0, MOST), `and ${rest} more`] : problems,
    }
  }
  const doc = parsed.data as ArtifactDoc
  if (stage === 'stored') {
    const strange = filesOf(doc.blocks)
      .map(({ src }) => src)
      .filter((src) => !ASSET.test(src) || !Object.hasOwn(doc.assets ?? {}, src))
    if (strange.length)
      return { ok: false, problems: strange.map((src) => `file is not in the artifact: ${src}`) }
  }

  return { ok: true, doc }
}

function articleProblems(blocks: unknown[]): string[] {
  return blocks.flatMap((block, i) =>
    (block as Block).type === 'stats'
      ? [`blocks[${i}] (stats): an article has no tiles, use a section with text`]
      : [],
  )
}

export const isSafeLink = (href: string) => LINK.test(href)
