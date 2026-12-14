import { dirname } from 'node:path'

import type { HarnessLevel, HarnessInactive } from '@shared/harness'
import { isRecord } from '@shared/records'

import type { FoundItem } from '../../scan/found-item'
import { readJson } from '../../scan/harness-files'
import { hookItems } from '../../scan/hook-items'

/** Файл hooks.json одного места: уровень, подпись и работает ли он в IDE. */
export type AgyHooksFile = {
  level: HarnessLevel
  file: string
  label: string
  inactive: HarnessInactive | null
  home: string
}

/**
 * Обработчики события в виде Claude Code (группа с matcher и hooks): у PreToolUse и PostToolUse
 * `agy` уже пишет группы, у остальных событий - обработчики подряд, без matcher.
 */
const groupsOf = (entries: readonly unknown[]): unknown[] =>
  entries.map((entry) =>
    isRecord(entry) && Array.isArray(entry['hooks']) ? entry : { matcher: '', hooks: [entry] },
  )

/**
 * Хуки `agy` (agy-customizations, hooks.md): `{ "<имя хука>": { enabled?, <событие>: [...] } }`.
 * Каждое имя - свой набор, `enabled: false` гасит его целиком. Команда идёт в папке hooks.json,
 * `~` раскрывается - скрипт `./x.sh` ищется от неё.
 */
export const agyHookItems = async (hooks: AgyHooksFile): Promise<FoundItem[]> => {
  const json = await readJson(hooks.file)
  const lists = await Promise.all(
    Object.entries(json).map(async ([name, spec]) => {
      if (!isRecord(spec)) return []

      const events = Object.entries(spec).filter(
        (entry): entry is [string, unknown[]] => entry[0] !== 'enabled' && Array.isArray(entry[1]),
      )
      const off = spec['enabled'] === false
      const items = await hookItems({
        provider: 'antigravity',
        level: hooks.level,
        label: hooks.label,
        file: hooks.file,
        hooks: Object.fromEntries(events.map(([event, entries]) => [event, groupsOf(entries)])),
        vars: { HOME: hooks.home },
        cwd: dirname(hooks.file),
        inactiveOf: () => hooks.inactive ?? (off ? { reason: 'disabled' } : null),
      })

      return items.map((item) => ({ ...item, name: `${name} · ${item.name}` }))
    }),
  )

  return lists.flat()
}
