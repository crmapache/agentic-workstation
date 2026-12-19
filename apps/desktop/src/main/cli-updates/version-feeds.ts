import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

import { isRecord } from '@shared/records'

import type { FetchText } from './cli-subjects'

/** Версия `x.y.z` в строке: `rust-v0.179.0`, `1.6.1,5833254750781440`, `2.10.1\n`; нет - null. */
export const versionOf = (value: unknown): string | null =>
  typeof value === 'string' ? (/(\d+\.\d+\.\d+)/.exec(value)?.[1] ?? null) : null

const jsonOf = (text: string | null): unknown => {
  try {
    return text === null ? null : (JSON.parse(text) as unknown)
  } catch {
    return null
  }
}

/** Источник последней версии: как спросить и где в ответе версия. */
export type VersionFeed = (fetchText: FetchText, installed: string) => Promise<string | null>

/** Версия - весь ответ текстом (`downloads.claude.ai/…/latest`, `code.kimi.com/kimi-code/latest`). */
export const textFeed =
  (url: string): VersionFeed =>
  async (fetchText) =>
    versionOf(await fetchText(url))

/** Версия - поле ответа JSON. */
export const jsonFeed =
  (url: string, pick: (body: Record<string, unknown>) => unknown): VersionFeed =>
  async (fetchText) => {
    const body = jsonOf(await fetchText(url))

    return isRecord(body) ? versionOf(pick(body)) : null
  }

/** npm: метка выпуска пакета (`latest`, `stable`) - то, что ставит `npm install -g пакет`. */
export const npmFeed = (pkg: string, tag = 'latest'): VersionFeed =>
  jsonFeed(`https://registry.npmjs.org/-/package/${pkg}/dist-tags`, (body) => body[tag])

/** Формула Homebrew: `versions.stable` - то, что ставит `brew upgrade`. */
export const brewFormulaFeed = (name: string): VersionFeed =>
  jsonFeed(`https://formulae.brew.sh/api/formula/${name}.json`, (body) =>
    isRecord(body['versions']) ? body['versions']['stable'] : null,
  )

/** Каск Homebrew: `version` (у Antigravity - с номером сборки через запятую, берётся версия). */
export const brewCaskFeed = (name: string): VersionFeed =>
  jsonFeed(`https://formulae.brew.sh/api/cask/${name}.json`, (body) => body['version'])

/**
 * Канал обновлений Claude Code (`autoUpdatesChannel` в его настройках): `stable` - отстаёт от
 * `latest` на выпуск. Нет настройки или не прочлась - `latest`, как у самого CLI.
 */
export const claudeChannel = async (): Promise<'latest' | 'stable'> => {
  const settings = jsonOf(
    await readFile(join(homedir(), '.claude', 'settings.json'), 'utf8').catch(() => null),
  )

  return isRecord(settings) && settings['autoUpdatesChannel'] === 'stable' ? 'stable' : 'latest'
}

/** Платформа в именах манифестов Antigravity: `darwin_arm64`, `windows_amd64`. */
export const agyPlatform = (
  platform: NodeJS.Platform = process.platform,
  arch: string = process.arch,
): string => `${platform === 'win32' ? 'windows' : platform}_${arch === 'x64' ? 'amd64' : arch}`
