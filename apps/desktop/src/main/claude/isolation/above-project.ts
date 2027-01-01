import { stat, readdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { sep, join, dirname, resolve, basename } from 'node:path'

import { readText } from '../../harness/scan/harness-files'
import { metaText, markdownOf } from '../../harness/scan/harness-markdown'

/**
 * Скиллы, команды и агенты папок выше проекта. Claude Code ищет их вверх до корня git, а в папке без
 * git - до домашней: слои настроек (`--setting-sources`) их не отрезают, а инструкции тех же папок
 * отрезает `claudeMdExcludes`. Здесь они выключаются поимённо. Имя, которое есть и в самом проекте,
 * не трогается: у CLI ближний главнее, и выключение сняло бы проектный (замер 2.1.358).
 */

const isThere = (path: string): Promise<boolean> =>
  stat(path).then(
    () => true,
    () => false,
  )

/** Папки выше проекта, где CLI ищет скиллы: до корня git включительно или до домашней без неё. */
const searchedAbove = async (cwd: string, home: string): Promise<string[]> => {
  const above: string[] = []

  for (let dir = resolve(cwd); !(await isThere(join(dir, '.git')));) {
    dir = dirname(dir)
    // Дошли до домашней папки или корня диска: личный слой отрезан слоями настроек.
    if (dir === home || dirname(dir) === dir) break

    above.push(dir)
  }

  return above
}

/** Файлы .md папки с подпапками; папки нет - пусто. */
const markdownIn = async (dir: string): Promise<string[]> =>
  (await readdir(dir, { recursive: true }).catch(() => [])).filter((name) => name.endsWith('.md'))

const metaNameOf = async (file: string): Promise<string> => {
  const text = await readText(file)

  return text === null ? '' : metaText(markdownOf(text).meta, 'name')
}

type Names = { skills: Set<string>; agents: Set<string> }

/** Имена скиллов, команд и агентов одной папки: по имени файла и по шапке - CLI знает оба. */
const namesIn = async (folder: string): Promise<Names> => {
  const claude = join(folder, '.claude')
  const [skills, commands, agents] = await Promise.all([
    readdir(join(claude, 'skills')).catch(() => []),
    markdownIn(join(claude, 'commands')),
    markdownIn(join(claude, 'agents')),
  ])
  const skillMetas = skills.map((name) => metaNameOf(join(claude, 'skills', name, 'SKILL.md')))
  const agentMetas = agents.map((name) => metaNameOf(join(claude, 'agents', name)))

  return {
    skills: new Set(
      [
        ...skills,
        ...(await Promise.all(skillMetas)),
        ...commands.map((name) => name.slice(0, -'.md'.length).split(sep).join(':')),
      ].filter(Boolean),
    ),
    agents: new Set(
      [...agents.map((name) => basename(name, '.md')), ...(await Promise.all(agentMetas))].filter(
        Boolean,
      ),
    ),
  }
}

/** Настройки запуска, которые выключают чужое из папок выше; выключать нечего - пусто. */
export const aboveOverrides = async (
  cwd: string,
  home = homedir(),
): Promise<{ skillOverrides?: Record<string, 'off'>; permissions?: { deny: string[] } }> => {
  const folders = await searchedAbove(cwd, home)

  if (folders.length === 0) return {}

  const [own, ...above] = await Promise.all([cwd, ...folders].map(namesIn))
  const foreign = (kind: keyof Names) =>
    [...new Set(above.flatMap((names) => [...names[kind]]))].filter(
      (name) => !own?.[kind].has(name),
    )
  const skills = foreign('skills')
  const agents = foreign('agents')

  return {
    ...(skills.length > 0 && {
      skillOverrides: Object.fromEntries(skills.map((name) => [name, 'off' as const])),
    }),
    ...(agents.length > 0 && { permissions: { deny: agents.map((name) => `Agent(${name})`) } }),
  }
}
