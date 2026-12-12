import { join, basename } from 'node:path'

import type { HarnessLevel, HarnessInactive } from '@shared/harness'
import type { ProviderId } from '@shared/providers'

import { SKILL_MARK } from '../../walkthrough/walkthrough-skill'
import type { FoundItem } from './found-item'
import { foundItem } from './found-item'
import { realOf, filesIn, readText, folderNames, folderFingerprint } from './harness-files'
import { metaText, tokensOf, markdownOf } from './harness-markdown'

/** Папка скиллов одного уровня: как провайдер их зовёт и отдаёт модели. */
export type SkillShelf = {
  provider: ProviderId
  level: HarnessLevel
  dir: string
  /** Подпись папки в группе: ~/.claude/skills, плагин. */
  group: string | null
  /** Команда, которой скилл зовёт человек; null - только модель. */
  commandOf: (name: string, meta: Record<string, unknown>) => string | null
  /** Видит ли модель скилл в списке и берёт ли сама. */
  modelInvokes: (meta: Record<string, unknown>) => boolean
  /** Скиллы одним файлом `<имя>.md` рядом с папками (OpenCode, Kimi). */
  flat?: boolean | undefined
  inactive?: HarnessInactive | null | undefined
}

/** Описание скилла: description и «когда брать», если провайдер держит их отдельно. */
const descriptionOf = (meta: Record<string, unknown>): string =>
  [metaText(meta, 'description'), metaText(meta, 'when_to_use') || metaText(meta, 'whenToUse')]
    .filter(Boolean)
    .join(' ')

const skillItem = async (
  shelf: SkillShelf,
  file: string,
  folder: string | null,
): Promise<FoundItem | null> => {
  const text = await readText(file)

  if (text === null) return null

  const { meta } = markdownOf(text)
  const name = metaText(meta, 'name') || (folder ? basename(folder) : basename(file, '.md'))
  const description = descriptionOf(meta)
  const model = shelf.modelInvokes(meta)
  const print = folder ? await folderFingerprint(folder) : null
  const others = print?.files.filter((one) => one !== 'SKILL.md') ?? []

  return foundItem({
    provider: shelf.provider,
    // Скилл, который пишет сама IDE (walkthrough, ADR 0142), - её уровень, а не человека.
    level: text.includes(SKILL_MARK) ? 'ide' : shelf.level,
    kind: 'skill',
    name,
    group: shelf.group,
    file,
    realFile: await realOf(file),
    trigger: { type: 'invoke', command: shelf.commandOf(name, meta), model },
    rawDescription: description,
    startTokens: model ? tokensOf(`${name} ${description}`) : 0,
    inactive: shelf.inactive ?? null,
    notes: description ? [] : [{ type: 'no-description' }],
    content: others.length ? `${text}\n\nOther files of the skill: ${others.join(', ')}` : text,
    ...(print && { hash: print.hash }),
    slot: `skill:${name}`,
  })
}

/** Скиллы одной папки: `<имя>/SKILL.md`, у flat - ещё `<имя>.md` рядом. */
export const skillItems = async (shelf: SkillShelf): Promise<FoundItem[]> => {
  const folders = await folderNames(shelf.dir)
  const flat = shelf.flat
    ? (await filesIn(shelf.dir, '.md', 0)).filter((file) => file !== 'SKILL.md')
    : []
  const items = await Promise.all([
    ...folders.map((name) => {
      const folder = join(shelf.dir, name)

      return skillItem(shelf, join(folder, 'SKILL.md'), folder)
    }),
    ...flat.map((file) => skillItem(shelf, join(shelf.dir, file), null)),
  ])

  return items.filter((item): item is FoundItem => item !== null)
}
