import { join, dirname, basename } from 'node:path'

import type { FoundItem } from '../../scan/found-item'
import { isFile, tildeOf, readText } from '../../scan/harness-files'
import { instructionItems } from '../../scan/instruction-items'
import type { CodexSetup, CodexProject } from './codex-config'
import { chainOf, docMaxBytesOf, fallbackNamesOf } from './codex-config'

const OVERRIDE = 'AGENTS.override.md'
const AGENTS = 'AGENTS.md'

/**
 * Личный файл Codex: AGENTS.override.md, если в нём есть текст, иначе AGENTS.md - не оба.
 * Так человек на время подменяет свои указания, не трогая основной файл.
 */
const globalFile = async (codexHome: string): Promise<string | null> => {
  for (const name of [OVERRIDE, AGENTS]) {
    const file = join(codexHome, name)

    if ((await readText(file))?.trim()) return file
  }

  return null
}

export const globalInstructionItems = async (setup: CodexSetup): Promise<FoundItem[]> => {
  const file = await globalFile(setup.codexHome)

  return file
    ? instructionItems({
        provider: 'codex',
        level: 'user',
        file,
        label: tildeOf(file, setup.home),
        trigger: { type: 'always' },
      })
    : []
}

/** Файл папки: первый существующий из override, AGENTS.md и запасных имён настроек. */
const folderFile = async (dir: string, names: readonly string[]): Promise<string | null> => {
  for (const name of names) {
    if (await isFile(join(dir, name))) return join(dir, name)
  }

  return null
}

/**
 * Инструкции проекта: по файлу на папку от корня проекта до самого проекта (глубже Codex не
 * смотрит). Вместе они ограничены project_doc_max_bytes: файл, на котором предел кончился,
 * Codex обрезает, следующие не читает - у их разделов замечание «длиннее предела».
 */
export const projectInstructionItems = async (
  setup: CodexSetup,
  project: CodexProject,
): Promise<FoundItem[]> => {
  const names = [OVERRIDE, AGENTS, ...fallbackNamesOf(setup)]
  const limit = docMaxBytesOf(setup)
  const files = await Promise.all(chainOf(project).map((dir) => folderFile(dir, names)))
  const items: FoundItem[] = []
  let remaining = limit

  for (const file of files) {
    const text = file ? await readText(file) : null

    // Пустой файл Codex пропускает и предел на него не тратит.
    if (!file || !text?.trim()) continue

    const bytes = Buffer.byteLength(text)
    const found = await instructionItems({
      provider: 'codex',
      level: 'project',
      file,
      // Свой файл проекта - коротким именем, файл папки над проектом - путём.
      label: dirname(file) === project.path ? basename(file) : tildeOf(file, setup.home),
      trigger: { type: 'always' },
    })

    items.push(...found)
    // Папок выше проекта в проекте без личного слоя Codex не читает: предела они не тратят.
    if (setup.only && dirname(file) !== project.path) continue

    if (bytes > remaining) {
      for (const item of found) item.notes.push({ type: 'over-limit', limit })
    }

    remaining = Math.max(0, remaining - bytes)
  }

  return items
}
