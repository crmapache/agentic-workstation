import type { Block, BlockOf } from './registry.ts'

/** Чем файл служит на странице: картинке в блоке image не годится видео, и наоборот. */
export type FileUse = 'picture' | 'video' | 'audio' | 'file'

type Change = (src: string, use: FileUse) => string

/** Те же блоки, где каждый адрес файла прошёл через change. */
export const mapFiles = (blocks: readonly Block[], change: Change): Block[] =>
  blocks.map((block) => mapBlock(block, change))

const mapBlock = (block: Block, change: Change): Block => {
  const picture = (src: string) => change(src, 'picture')
  switch (block.type) {
    case 'section':
    case 'pair':
      return { ...block, blocks: mapFiles(block.blocks, change) }
    case 'tabs':
      return {
        ...block,
        items: block.items.map((item) => ({ ...item, blocks: mapFiles(item.blocks, change) })),
      }
    case 'image':
    case 'marks':
    case 'screen':
      return { ...block, src: picture(block.src) }
    case 'audio':
      return { ...block, src: change(block.src, 'audio') }
    case 'video':
      return {
        ...block,
        src: change(block.src, 'video'),
        ...(block.poster ? { poster: picture(block.poster) } : {}),
      }
    case 'slider':
      return { ...block, before: picture(block.before), after: picture(block.after) }
    case 'gallery':
      return { ...block, items: block.items.map((item) => ({ ...item, src: picture(item.src) })) }
    case 'files':
      return {
        ...block,
        items: block.items.map((item) => ({ ...item, src: change(item.src, 'file') })),
      }
    default:
      return block
  }
}

/** Файлы страницы по порядку и чем каждый служит. */
export const filesOf = (blocks: readonly Block[]): { src: string; use: FileUse }[] => {
  const found: { src: string; use: FileUse }[] = []
  mapFiles(blocks, (src, use) => {
    found.push({ src, use })

    return src
  })

  return found
}

/** Блоки карт: под точки каждой IDE считает контур. */
export const mapsOf = (blocks: readonly Block[]): BlockOf<'map'>[] =>
  blocks.flatMap((block): BlockOf<'map'>[] => {
    if (block.type === 'map') return [block]
    if (block.type === 'section' || block.type === 'pair') return mapsOf(block.blocks)
    if (block.type === 'tabs') return block.items.flatMap((item) => mapsOf(item.blocks))

    return []
  })
