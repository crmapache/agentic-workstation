import { join, basename } from 'node:path'

import type { HarnessNote } from '@shared/harness'

import type { FoundItem } from '../../scan/found-item'
import { isFile, readText, folderNames } from '../../scan/harness-files'
import { metaFlag, metaText, markdownOf, firstLineOf } from '../../scan/harness-markdown'
import { skillItems } from '../../scan/skill-items'
import type { KimiPlace } from './kimi-config'

/** Виды скиллов Kimi 2.7: prompt и inline - обычные, flow - только человеком, reference - справка. */
const TYPES = ['prompt', 'inline', 'flow', 'reference']

const typeOf = (meta: Record<string, unknown>): string => metaText(meta, 'type') || 'prompt'

const noModel = (meta: Record<string, unknown>): boolean =>
  ['disableModelInvocation', 'disable-model-invocation', 'disable_model_invocation'].some(
    (key) => metaFlag(meta, key) === true,
  )

/** Обходить вглубь до стольких папок-разделов (Kimi - до 8, на деле разделы мелкие). */
const CATEGORY_DEPTH = 3

/**
 * Папки, где Kimi ищет скиллы-папки: корень и разделы - подпапки без SKILL.md (Kimi обходит их
 * вглубь). Скрытые и node_modules Kimi пропускает.
 */
const categoriesOf = async (dir: string, depth = 0): Promise<string[]> => {
  if (depth >= CATEGORY_DEPTH) return []

  const names = (await folderNames(dir)).filter((name) => name !== 'node_modules')
  const nested = await Promise.all(
    names.map(async (name) =>
      (await isFile(join(dir, name, 'SKILL.md')))
        ? []
        : [join(dir, name), ...(await categoriesOf(join(dir, name), depth + 1))],
    ),
  )

  return nested.flat()
}

/**
 * Что знает о скилле только Kimi: скилл-папка без `name` или `description` в шапке и скилл
 * неизвестного вида пропускаются; у скилла одним файлом описание по умолчанию - первая строка.
 */
const refine = async (item: FoundItem, shelf: KimiPlace): Promise<FoundItem> => {
  const text = (await readText(item.file ?? '')) ?? ''
  const { meta, body } = markdownOf(text)
  const folderSkill = basename(item.file ?? '') === 'SKILL.md'
  const missing = folderSkill ? ['name', 'description'].filter((key) => !metaText(meta, key)) : []
  const unknownType = !TYPES.includes(typeOf(meta))
  const notes: HarnessNote[] = [
    ...missing.map((field) => ({ type: 'ignored' as const, field })),
    ...(unknownType ? [{ type: 'ignored' as const, field: 'type' }] : []),
  ]
  const rawDescription = item.rawDescription || (folderSkill ? '' : firstLineOf(body))
  const described = rawDescription !== '' || missing.includes('description')

  return {
    ...item,
    rawDescription,
    startTokens: notes.length ? 0 : item.startTokens,
    notes: described ? notes : [...notes, { type: 'no-description' }],
    inactive: shelf.inactive ?? (notes.length ? { reason: 'disabled' } : null),
    slot: `skill:${item.name.toLowerCase()}`,
  }
}

/**
 * Скиллы Kimi одной папки: `<имя>/SKILL.md` (и в разделах) или `<имя>.md` в корне. Зовёт человек
 * `/skill:<имя>`; flow - только человек, reference - никто, её читают другие скиллы.
 */
export const kimiSkills = async (shelf: KimiPlace): Promise<FoundItem[]> => {
  const dirs = [shelf.path, ...(await categoriesOf(shelf.path))]
  const lists = await Promise.all(
    dirs.map((dir) =>
      skillItems({
        provider: 'kimi',
        level: shelf.level,
        dir,
        group: shelf.label,
        commandOf: (name, meta) => (typeOf(meta) === 'reference' ? null : `/skill:${name}`),
        modelInvokes: (meta) => ['prompt', 'inline'].includes(typeOf(meta)) && !noModel(meta),
        flat: dir === shelf.path,
        inactive: shelf.inactive,
      }),
    ),
  )

  return Promise.all(lists.flat().map((item) => refine(item, shelf)))
}
