import { join, dirname } from 'node:path'

import type { HarnessInactive } from '@shared/harness'

import type { ScanContext } from '../../scan/found-item'
import { kimiAgent } from '../../../kimi/kimi-agent'
import { nearestGitRoot } from '../../../statistics/places/git-root'

/**
 * Как IDE поднимает Kimi: папка панели в userData (provider-panels.ts), из неё запуск
 * `kimi acp` с `KIMI_CODE_HOME`. Папку берём из самого запуска, указания - те, что IDE пишет в
 * профиль агента (kimi-profile.ts).
 */
export const kimiLaunch = (context: ScanContext): { kimiHome: string; briefing: string } => {
  const root = join(context.dataDir, 'kimi')
  const agent = kimiAgent(root)

  return {
    kimiHome: agent.launch('default').env['KIMI_CODE_HOME'] ?? join(root, 'home'),
    briefing: agent.briefing,
  }
}

/** Подпись своей папки IDE - так, как Kimi её находит. */
export const IDE_LABEL = '$KIMI_CODE_HOME'

/** Папка Kimi человека: в IDE её заменяет своя (`KIMI_CODE_HOME`). */
export const personalOf = (context: ScanContext): string => join(context.home, '.kimi-code')

export const PERSONAL_LABEL = '~/.kimi-code'

export const IDE_HOME: HarnessInactive = { reason: 'ide-home' }

/**
 * Своя папка IDE для Kimi не доверяет ни одной папке проекта (`KIMI_CODE_TRUST_WORKSPACE` IDE
 * не ставит, ADR 0092): MCP и локальные настройки проекта не грузятся.
 */
export const UNTRUSTED: HarnessInactive = { reason: 'untrusted' }

/**
 * Папки от корня git вниз до проекта: их AGENTS.md Kimi собирает в этом порядке. Проект не в
 * git - только он сам.
 */
export const projectChainOf = async (project: string): Promise<string[]> => {
  const root = (await nearestGitRoot()(project)) ?? project

  if (project !== root && !project.startsWith(`${root}/`)) return [project]

  const dirs = [project]

  for (let dir = project; dir !== root && dir !== dirname(dir);) {
    dir = dirname(dir)
    dirs.unshift(dir)
  }

  return dirs
}
