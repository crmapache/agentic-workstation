import { homedir } from 'node:os'
import { join, dirname, resolve } from 'node:path'

import type { TaskInstructions } from '@shared/tasks'

/**
 * Уровень инструкций процесса Claude Code (ADR 0242), проверено на CLI 2.1.331 через `/context`:
 *
 * - taskOnly: `--setting-sources ''` - ни одного слоя настроек (с ними уходят хуки, плагины, свои
 *   агенты и разрешения человека), `--disable-slash-commands` - ни навыков, ни команд;
 *   CLAUDE.md и авто-память - только окружением (`CLAUDE_CODE_DISABLE_CLAUDE_MDS`,
 *   `CLAUDE_CODE_DISABLE_AUTO_MEMORY`): флаг их не гасит. `--safe-mode` не годится - он гасит и
 *   коннекторы IDE из `--mcp-config`, `--bare` - вход по подписке.
 * - project: `--setting-sources project,local` - настройки и хуки только проекта. Но CLI ищет
 *   CLAUDE.md, поднимаясь от папки к корню, и у проекта в домашней папке находит
 *   `~/.claude/CLAUDE.md` как «проектный» файл папки выше. Его и всё выше проекта отрезает
 *   `claudeMdExcludes` (глобы принимаются); авто-память человека - тоже прочь.
 */

/** Глоб без обратных косых: CLI сверяет пути в виде с прямыми косыми и на Windows. */
const glob = (path: string) => path.replaceAll('\\', '/')

/** Файлы инструкций папок выше проекта и личная папка Claude человека - не проектные. */
export const foreignInstructions = (cwd: string, home = homedir()): string[] => {
  const above: string[] = []

  for (let dir = dirname(resolve(cwd)); ; dir = dirname(dir)) {
    above.push(join(dir, 'CLAUDE.md'), join(dir, 'CLAUDE.local.md'), join(dir, '.claude', '**'))

    if (dirname(dir) === dir) break
  }

  return [join(home, '.claude', '**'), ...above].map(glob)
}

/** Настройки уровня project: файлы инструкций не проекта - мимо. */
export const projectSettings = (cwd: string, home = homedir()) => ({
  claudeMdExcludes: foreignInstructions(cwd, home),
})

/**
 * Аргументы уровня; полные - без аргументов. Настройки project - файлом (settingsFile): JSON с
 * кавычками аргументом запуска не идёт (батник CLI на Windows режет такую строку).
 */
export const instructionArgs = (
  level: TaskInstructions | undefined,
  settingsFile: string | null,
): string[] => {
  const wanted = level ?? 'full'

  if (wanted === 'taskOnly') return ['--setting-sources', '', '--disable-slash-commands']
  if (wanted === 'project') {
    return [
      '--setting-sources',
      'project,local',
      ...(settingsFile ? ['--settings', settingsFile] : []),
    ]
  }

  return []
}

/** Окружение уровня: CLAUDE.md и авто-память гасит только оно. */
export const instructionEnv = (level: TaskInstructions | undefined): Record<string, string> => {
  if (level === 'taskOnly') {
    return { CLAUDE_CODE_DISABLE_CLAUDE_MDS: '1', CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1' }
  }

  return level === 'project' ? { CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1' } : {}
}
