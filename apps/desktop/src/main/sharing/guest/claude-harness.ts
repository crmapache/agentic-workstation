import { dirname, basename } from 'node:path'

import type { GuestText, GuestAgent } from '../claude-request'
import type { GuestHarness, HarnessEntry } from '../harness/guest-harness'
import { readText } from '../../harness/scan/harness-files'
import { metaText, markdownOf } from '../../harness/scan/harness-markdown'

/** Имя, которое у хозяина станет папкой: `plugin:skill` и пробелы - через дефис. */
export const plainName = (name: string): string =>
  name.replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^[-_]+|-+$/g, '')

/**
 * Скилл целиком. Соседние файлы скилла остаются у гостя, и текст говорит, где: агент прочтёт их
 * своими руками.
 */
const asText = async (entry: HarnessEntry): Promise<GuestText[]> => {
  const name = plainName(entry.name)
  const text = await readText(entry.path)

  if (!name || text === null) return []

  const folder = dirname(entry.path)
  const place =
    basename(entry.path) === 'SKILL.md'
      ? `\n\nThe folder of this skill on the computer of the user: ${folder}\n`
      : ''

  return [{ name, text: `${text}${place}` }]
}

const asAgent = async (entry: HarnessEntry): Promise<GuestAgent[]> => {
  const name = plainName(entry.name)
  const text = await readText(entry.path)

  if (!name || text === null) return []

  const { meta, body } = markdownOf(text)

  return [{ name, description: metaText(meta, 'description') || entry.description, prompt: body }]
}

/** Скиллы, команды и агенты гостя в том виде, в каком их ставит Claude Code у хозяина. */
export const claudeHarness = async (
  harness: GuestHarness,
): Promise<{ skills: GuestText[]; commands: GuestText[]; agents: GuestAgent[] }> => {
  const [skills, commands, agents] = await Promise.all([
    Promise.all(harness.skills.map(asText)),
    Promise.all(harness.commands.map(asText)),
    Promise.all(harness.agents.map(asAgent)),
  ])

  return { skills: skills.flat(), commands: commands.flat(), agents: agents.flat() }
}
