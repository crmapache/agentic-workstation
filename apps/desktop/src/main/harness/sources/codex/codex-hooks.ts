import { join } from 'node:path'

import type { HarnessLevel, HarnessInactive } from '@shared/harness'
import { isRecord } from '@shared/records'

import type { FoundItem } from '../../scan/found-item'
import { tildeOf, readJson } from '../../scan/harness-files'
import type { HookPlace } from '../../scan/hook-items'
import { hookItems } from '../../scan/hook-items'
import type { CodexSetup } from './codex-config'
import { tableAt, hooksOffOf, projectGateOf, CODEX_SYSTEM_DIR } from './codex-config'

/** Событие ключом состояния: `PreToolUse` → `pre_tool_use`. */
const snakeOf = (event: string): string =>
  event.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase()

/**
 * Состояние хука в `config.toml` человека, ключ `<файл>:<событие>:<группа>:<хук>`: `enabled =
 * false` - выключен; нет `trusted_hash` - человек хук не проверил, и Codex его пропускает.
 * Хэш Codex считает по своим правилам - сверить его с хуком скан не может, только наличие.
 */
const stateOf =
  (setup: CodexSetup, file: string) =>
  (place: HookPlace): HarnessInactive | null => {
    const key = `${file}:${snakeOf(place.event)}:${place.group}:${place.index}`

    if (setup.only) return setup.only.approvedHooks.has(key) ? null : { reason: 'untrusted' }

    const state = tableAt(setup.user, 'hooks', 'state')[key]

    if (isRecord(state) && state['enabled'] === false) return { reason: 'disabled' }

    return isRecord(state) && typeof state['trusted_hash'] === 'string'
      ? null
      : { reason: 'untrusted' }
  }

/** Переменные в командах хуков Codex. */
export const hookVarsOf = (setup: CodexSetup): Readonly<Record<string, string>> => ({
  HOME: setup.home,
  CODEX_HOME: setup.codexHome,
})

type HookFile = {
  level: HarnessLevel
  file: string
  label: string
  inactiveOf: (place: HookPlace) => HarnessInactive | null
}

/**
 * Хуки Codex из файлов `hooks.json` (формат Claude Code): политика организации - без проверки
 * человеком, личные - по состоянию в настройках, проектные - ещё и при доверии проекту.
 */
export const codexHookItems = async (setup: CodexSetup): Promise<FoundItem[]> => {
  const off = hooksOffOf(setup)
  const userFile = join(setup.codexHome, 'hooks.json')
  const project = setup.project
  const files: HookFile[] = [
    {
      level: 'policy',
      file: join(CODEX_SYSTEM_DIR, 'hooks.json'),
      label: join(CODEX_SYSTEM_DIR, 'hooks.json'),
      inactiveOf: () => null,
    },
    {
      level: 'user',
      file: userFile,
      label: tildeOf(userFile, setup.home),
      inactiveOf: stateOf(setup, userFile),
    },
  ]

  if (project) {
    const file = join(project.path, '.codex', 'hooks.json')
    const state = stateOf(setup, file)

    files.push({
      level: 'project',
      file,
      label: '.codex/hooks.json',
      inactiveOf: (place) => projectGateOf(setup) ?? state(place),
    })
  }

  const items = await Promise.all(
    files.map(async (source) =>
      hookItems({
        provider: 'codex',
        level: source.level,
        label: source.label,
        file: source.file,
        hooks: (await readJson(source.file))['hooks'],
        vars: hookVarsOf(setup),
        inactiveOf: (place) => (off ? { reason: 'disabled' } : source.inactiveOf(place)),
      }),
    ),
  )

  return items.flat()
}
