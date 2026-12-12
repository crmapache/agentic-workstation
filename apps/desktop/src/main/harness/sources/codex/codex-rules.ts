import { join } from 'node:path'

import type { HarnessLevel, HarnessInactive } from '@shared/harness'

import type { FoundItem } from '../../scan/found-item'
import { foundItem } from '../../scan/found-item'
import { realOf, filesIn, readText } from '../../scan/harness-files'

/** Папка правил команд Codex (`rules/*.rules`) одного уровня. */
export type RuleShelf = {
  level: HarnessLevel
  dir: string
  group: string
  inactive: HarnessInactive | null
}

const PATTERN = /pattern\s*=\s*\[([^\]]*)/
const DECISION = /decision\s*=\s*["'](\w+)["']/
const WORD = /["']([^"']*)["']/g

/** Правил в описании: дальше - карточка, у файла их бывают десятки. */
const SUMMARY_RULES = 6

/**
 * Первые правила файла словами: «allow git add, forbidden rm -rf». Решение по умолчанию у
 * prefix_rule - allow; вложенные варианты слов в описание не идут.
 */
const summaryOf = (text: string): string =>
  text
    .split('prefix_rule')
    .slice(1, SUMMARY_RULES + 1)
    .map((rule) => {
      const words = [...(PATTERN.exec(rule)?.[1] ?? '').matchAll(WORD)].map(([, word]) => word)

      return `${DECISION.exec(rule)?.[1] ?? 'allow'} ${words.join(' ')}`.trim()
    })
    .join(', ')

/**
 * Правила execpolicy (`prefix_rule(pattern=[...], decision=...)`): какие команды Codex пускает без
 * вопроса, о каких спрашивает, какие запрещает. Файл - одна карточка разрешений.
 */
export const ruleItems = async (shelf: RuleShelf): Promise<FoundItem[]> => {
  const files = await filesIn(shelf.dir, '.rules', 0)
  const items = await Promise.all(
    files.map(async (relative) => {
      const file = join(shelf.dir, relative)
      const text = await readText(file)

      return text === null
        ? null
        : foundItem({
            provider: 'codex',
            level: shelf.level,
            kind: 'permissions',
            name: relative,
            group: shelf.group,
            file,
            realFile: await realOf(file),
            trigger: { type: 'settings' },
            rawDescription: summaryOf(text),
            inactive: shelf.inactive,
            content: `Codex command rules (execpolicy) ${shelf.group}/${relative}:\n${text}`,
          })
    }),
  )

  return items.filter((item): item is FoundItem => item !== null)
}
