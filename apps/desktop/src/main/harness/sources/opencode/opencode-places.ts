import { join, dirname } from 'node:path'

import type { HarnessInactive } from '@shared/harness'

import type { ScanContext } from '../../scan/found-item'

/**
 * Глобальная папка OpenCode в IDE: процесс идёт с `XDG_CONFIG_HOME=<userData>/opencode/config`
 * (opencode-service.ts, opencode-server.ts), так что `~/.config/opencode` человека он не видит.
 */
export const globalOf = (context: ScanContext): string =>
  join(context.dataDir, 'opencode', 'config', 'opencode')

/** Папка человека, которую OpenCode читает в терминале, но не в IDE. */
export const personalOf = (context: ScanContext): string =>
  join(context.home, '.config', 'opencode')

/** Подписи: глобальная папка - так, как OpenCode её находит, человека - путём от `~`. */
export const GLOBAL_LABEL = '$XDG_CONFIG_HOME/opencode'
export const PERSONAL_LABEL = '~/.config/opencode'

export const IDE_HOME: HarnessInactive = { reason: 'ide-home' }

/**
 * Папки, где OpenCode ищет AGENTS.md и CLAUDE.md проекта: от проекта вверх до `~` включительно;
 * проект вне домашней папки - только он сам.
 */
export const chainOf = (project: string, home: string): string[] => {
  if (project !== home && !project.startsWith(`${home}/`)) return [project]

  const dirs = [project]

  for (let dir = project; dir !== home && dir !== dirname(dir);) {
    dir = dirname(dir)
    dirs.push(dir)
  }

  return dirs
}
