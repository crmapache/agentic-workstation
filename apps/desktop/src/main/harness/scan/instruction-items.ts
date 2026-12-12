import { homedir } from 'node:os'
import { join, dirname, isAbsolute } from 'node:path'

import type { HarnessLevel, HarnessTrigger, HarnessInactive } from '@shared/harness'
import type { ProviderId } from '@shared/providers'

import type { FoundItem } from './found-item'
import { foundItem } from './found-item'
import { isFile, realOf, tildeOf, readText } from './harness-files'
import { tokensOf, markdownOf, sectionsOf, firstLineOf } from './harness-markdown'

/** Файл инструкций: где лежит, как его подписать и когда он в контексте. */
export type InstructionFile = {
  provider: ProviderId
  level: HarnessLevel
  file: string
  /** Подпись файла: CLAUDE.md, ~/.codex/AGENTS.md, apps/web/CLAUDE.md. */
  label: string
  trigger: HarnessTrigger
  inactive?: HarnessInactive | null | undefined
  /** Импорты `@путь` (Claude Code): импортированный файл - своими разделами рядом. */
  imports?: boolean | undefined
}

/** Импорт Claude Code: `@путь` словом в тексте, ведёт на .md. Код и адреса почты - не импорт. */
const IMPORT = /(?:^|\s)@((?:~\/|\.{0,2}\/)?[\w./-]+\.md)\b/g

const importPaths = (text: string, from: string): string[] =>
  [...text.matchAll(IMPORT)].map(([, path = '']) => {
    if (path.startsWith('~/')) return join(homedir(), path.slice(2))

    return isAbsolute(path) ? path : join(dirname(from), path)
  })

const sectionItems = async (source: InstructionFile, text: string): Promise<FoundItem[]> => {
  const { body, bodyLine } = markdownOf(text)
  const sections = sectionsOf(body, bodyLine, source.label)
  const always = source.trigger.type === 'always'
  const realFile = await realOf(source.file)

  return sections.map((section) =>
    foundItem({
      provider: source.provider,
      level: source.level,
      kind: 'instructions',
      // Имя - тема раздела: файл и так виден группой, а «~/.claude/CLAUDE.md › …» на плитке
      // обрезалось до пути.
      name: sections.length > 1 ? section.title : source.label,
      group: source.label,
      file: source.file,
      realFile,
      line: section.line,
      trigger: source.trigger,
      rawDescription: firstLineOf(section.text.replace(/^#.*$/m, '')) || section.title,
      startTokens: always ? tokensOf(section.text) : 0,
      inactive: source.inactive ?? null,
      content: `${source.label} › ${section.title}\n\n${section.text}`,
    }),
  )
}

/**
 * Инструкции файла по разделам (ADR 0185): карточка на раздел, а не на файл в пятнадцать тем.
 * Импорты `@путь` - разделами того же уровня; потерянный импорт - замечанием у первого раздела.
 */
export const instructionItems = async (source: InstructionFile): Promise<FoundItem[]> => {
  const text = await readText(source.file)

  if (text === null || !text.trim()) return []

  const items = await sectionItems(source, text)

  if (!source.imports) return items

  for (const path of [...new Set(importPaths(text, source.file))]) {
    const first = items[0]

    if (!(await isFile(path))) {
      first?.notes.push({ type: 'missing-file', path })
      continue
    }

    const imported = await readText(path)

    if (imported?.trim()) {
      items.push(
        ...(await sectionItems(
          { ...source, file: path, label: `@${tildeOf(path, homedir())}`, imports: false },
          imported,
        )),
      )
    }
  }

  return items
}
