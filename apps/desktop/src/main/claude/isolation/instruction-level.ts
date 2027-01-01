import { createHash, randomUUID } from 'node:crypto'
import { rm, mkdir, rename, readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, dirname, resolve } from 'node:path'

import { HARNESS_APPROVED_ENV } from '@shared/project-harness'
import type { TaskInstructions } from '@shared/tasks'

import type { Environment } from '../../process/shell-env'
import { orRefuse } from '../../project-harness/harness-refusal'
import type { HarnessPolicy } from '../../project-harness/project-harness'
import { ideSkillsRoot } from '../../skills/ide-skill'
import { aboveOverrides } from './above-project'

/**
 * Уровень инструкций процесса Claude Code - один код на чаты, сценарии и задания (ADR 0242, 0319),
 * проверено на CLI 2.1.331 через `/context` и на 2.1.358 по запросам к подставному API:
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
 *
 * В проекте «только проектный харнес» полного уровня нет: он становится project, и не записались
 * настройки - запуска нет. Скиллы IDE лежат в личных папках и ушли бы вместе с ними, поэтому едут
 * своей папкой (`--add-dir`): имена без приставки, как были.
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

const LEVEL_ENV: Record<TaskInstructions, Environment> = {
  full: {},
  project: { CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1' },
  taskOnly: { CLAUDE_CODE_DISABLE_CLAUDE_MDS: '1', CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1' },
}

/** Чем уровень задаётся процессу: флаги и окружение поверх обычных. */
export type LevelLaunch = { args: string[]; env: Environment }

const projectLevel = (settingsFile: string | null): LevelLaunch => ({
  args: [
    '--setting-sources',
    'project,local',
    // Файлом, а не строкой: JSON с кавычками аргументом батник CLI на Windows режет.
    ...(settingsFile ? ['--settings', settingsFile] : []),
  ],
  env: LEVEL_ENV.project,
})

/**
 * Настройки запуска файлом в данных IDE, один на папку. Процессы одной папки поднимаются разом и
 * пишут один путь, поэтому файл встаёт переименованием целиком и перечитывается: недописанный
 * JSON CLI молча пропустил бы, и в проект вернулись бы инструкции папок выше.
 */
const settingsFileFor = async (dir: string, cwd: string, settings: object): Promise<string> => {
  const name = createHash('sha1').update(cwd).digest('hex').slice(0, 16)
  const file = join(dir, `${name}.json`)
  const own = join(dir, `${name}.${randomUUID()}.tmp`)
  const text = JSON.stringify(settings)

  await mkdir(dir, { recursive: true })

  try {
    await writeFile(own, text, 'utf8')
    await rename(own, file)
  } catch (error) {
    await rm(own, { force: true })
    throw error
  }

  if ((await readFile(file, 'utf8')) !== text) throw new Error(`${file} was changed by another run`)

  return file
}

export type LevelRequest = {
  level: TaskInstructions | undefined
  /** Папка процесса: у очереди - её worktree. */
  cwd: string
  /** Данные IDE. */
  dataDir: string
  /** Проект «только проектный харнес»; обычный - null. */
  policy: HarnessPolicy | null
}

/** Запуск уровня в обычном проекте: чаты - полные, у задания - его уровень. */
const ordinaryLaunch = async ({ level, cwd, dataDir }: LevelRequest): Promise<LevelLaunch> => {
  if (level === 'taskOnly') return TASK_ONLY
  if (level !== 'project') return { args: [], env: LEVEL_ENV.full }

  return projectLevel(
    await settingsFileFor(join(dataDir, 'task-instructions'), cwd, projectSettings(cwd)).catch(
      () => null,
    ),
  )
}

const TASK_ONLY: LevelLaunch = {
  args: ['--setting-sources', '', '--disable-slash-commands'],
  env: LEVEL_ENV.taskOnly,
}

/** Запуск в проекте «только проектный харнес»: полный уровень - проектный, сбой - отказ. */
const isolatedLaunch = async (
  { level, cwd, dataDir }: LevelRequest,
  policy: HarnessPolicy,
): Promise<LevelLaunch> => {
  const approved = { [HARNESS_APPROVED_ENV]: policy.approvedHash }

  if (level === 'taskOnly') return { ...TASK_ONLY, env: { ...TASK_ONLY.env, ...approved } }

  const file = await orRefuse('settings', async () =>
    settingsFileFor(join(dataDir, 'project-harness', 'claude'), cwd, {
      ...projectSettings(cwd),
      autoMemoryEnabled: false,
      ...(await aboveOverrides(cwd)),
    }),
  )
  const { args, env } = projectLevel(file)

  return {
    args: [...args, '--add-dir', ideSkillsRoot(dataDir)],
    env: { ...env, ...approved },
  }
}

/** Флаги и окружение уровня для процесса Claude Code; отрезать не вышло - HarnessRefusal. */
export const levelLaunch = (request: LevelRequest): Promise<LevelLaunch> =>
  request.policy ? isolatedLaunch(request, request.policy) : ordinaryLaunch(request)
