import type { ArtifactDoc } from './document.ts'
import { filesOf } from './files.ts'
import type { Block } from './registry.ts'

/**
 * Кусок страницы для обложки: заголовок и первые плитки, без файлов и карт. Лежит в записи
 * артефакта, а не в содержании, поэтому полка на втором компьютере рисуется сразу, ещё до того как
 * скачались сами страницы.
 */
const MOST_BYTES = 6000
const MOST_BLOCKS = 4

const hasFiles = (block: Block): boolean => {
  if (block.type === 'section' || block.type === 'pair') return block.blocks.some(hasFiles)
  if (block.type === 'tabs') return block.items.some((item) => item.blocks.some(hasFiles))

  return block.type === 'map' || filesOf([block]).length > 0
}

/** Длинные списки на обложке не видны: хватает начала. */
const trim = (block: Block): Block | null => {
  switch (block.type) {
    case 'section': {
      const blocks = block.blocks.filter((one) => !hasFiles(one)).flatMap((one) => trim(one) ?? [])

      return blocks.length ? { ...block, blocks: blocks.slice(0, 3) } : null
    }
    case 'pair':
    case 'tabs':
      return null
    case 'table':
      return { ...block, rows: block.rows.slice(0, 7), sort: undefined, filter: undefined }
    case 'text':
      return { ...block, text: block.text.slice(0, 900) }
    case 'code':
      return { ...block, code: block.code.slice(0, 600) }
    default:
      return hasFiles(block) ? null : block
  }
}

export const coverOf = (doc: ArtifactDoc): ArtifactDoc => {
  const { title, lead, kind, lang } = doc
  const head = { title, lead, kind, lang }
  const blocks: Block[] = []
  for (const block of doc.blocks) {
    const small = trim(block)
    if (!small) continue
    if (JSON.stringify([...blocks, small]).length > MOST_BYTES) break
    blocks.push(small)
    if (blocks.length === MOST_BLOCKS) break
  }

  return JSON.parse(JSON.stringify({ ...head, blocks })) as ArtifactDoc
}
