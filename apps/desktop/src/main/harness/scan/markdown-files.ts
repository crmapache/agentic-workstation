import { join } from 'node:path'

import { realOf, filesIn, readText } from './harness-files'
import type { Markdown } from './harness-markdown'
import { markdownOf } from './harness-markdown'

/** Файл Markdown из папки харнесса: путь от папки без окончания, текст и разобранная шапка. */
export type MarkdownFile = Markdown & {
  file: string
  realFile: string
  /** Путь от папки без окончания: `frontend/component` - имя команды и правила. */
  stem: string
  text: string
}

/** Файлы `*<suffix>` папки и её подпапок, прочитанные и разобранные; нечитаемые - мимо. */
export const markdownFiles = async (
  dir: string,
  depth = 3,
  suffix = '.md',
): Promise<MarkdownFile[]> => {
  const files = await filesIn(dir, suffix, depth)
  const read = await Promise.all(
    files.map(async (relative): Promise<MarkdownFile | null> => {
      const file = join(dir, relative)
      const text = await readText(file)

      return text === null
        ? null
        : {
            ...markdownOf(text),
            file,
            realFile: await realOf(file),
            stem: relative.slice(0, -suffix.length),
            text,
          }
    }),
  )

  return read.filter((item): item is MarkdownFile => item !== null)
}
