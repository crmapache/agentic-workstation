import { rm, lstat, mkdir, rmdir, rename, readFile, realpath, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

import { loginShellEnv } from '../process/shell-env'
import { claudeHome } from '../claude/history/transcript-paths'

/**
 * Скиллы, которые IDE держит на уровне пользователя (ADR 0142, 0278): walkthrough, artifact и canvas.
 * Файлы пишет собранная IDE при каждом запуске и обновляет вместе с собой; чужой скилл с тем же именем (без
 * метки IDE) не трогает.
 */
export type IdeSkill = {
  name: string
  /** SKILL.md с меткой IDE внутри. */
  text: string
  /** Файлы рядом с ним: справка, которую скилл просит прочитать. */
  files?: Readonly<Record<string, string>>
}

/** Метка файла IDE: по ней IDE узнаёт свой скилл и не трогает одноимённый скилл человека. */
export const SKILL_MARK =
  '<!-- Agentic Workstation keeps this skill: it rewrites the file on every start. -->'

/** Куда класть: скиллы Claude Code, Codex и общая папка `~/.agents/skills`, которую читает Codex. */
export type SkillPlaces = { claude: string; codex: string; agents: string }

/** Папки скиллов человека - из окружения, с которым запускаются CLI (login shell). */
export const skillPlaces = async (): Promise<SkillPlaces> => {
  const env = await loginShellEnv()
  const home = env['HOME'] || homedir()

  return {
    claude: join(await claudeHome(), 'skills'),
    codex: join(env['CODEX_HOME'] || join(home, '.codex'), 'skills'),
    agents: join(home, '.agents', 'skills'),
  }
}

/**
 * Папка скиллов IDE в её данных - для проектов «только проектный харнес» (ADR 0319): личные папки
 * там отрезаны. Раскладка проектная: Claude Code берёт скиллы из `.claude/skills` папки `--add-dir`.
 */
export const ideSkillsRoot = (dataDir: string): string => join(dataDir, 'ide-skills')

/** Сами скиллы IDE - Codex называют её корнем скиллов. */
export const ideSkillsDir = (dataDir: string): string =>
  join(ideSkillsRoot(dataDir), '.claude', 'skills')

/** Скилл в папке IDE: она целиком её, чужого там нет. */
export const keepIdeSkill = async (skill: IdeSkill, dataDir: string): Promise<void> => {
  const dir = join(ideSkillsDir(dataDir), skill.name)

  await mkdir(dir, { recursive: true })
  for (const [name, text] of Object.entries(skill.files ?? {})) await write(join(dir, name), text)
  await write(join(dir, 'SKILL.md'), skill.text)
}

const exists = (path: string): Promise<boolean> =>
  lstat(path).then(
    () => true,
    () => false,
  )

const textOf = (path: string): Promise<string | null> => readFile(path, 'utf8').catch(() => null)

const write = async (file: string, text: string): Promise<void> => {
  if ((await textOf(file)) === text) return

  await writeFile(`${file}.tmp`, text)
  await rename(`${file}.tmp`, file)
}

/** Записать скилл, если на его месте ничего нет или там скилл IDE; одинаковый - не трогать. */
const writeOwned = async (skills: string, skill: IdeSkill): Promise<void> => {
  const dir = join(skills, skill.name)
  const current = await textOf(join(dir, 'SKILL.md'))

  // Папка или ссылка без нашего файла - скилл человека (или ссылка его моста): не наше.
  if (current === null ? await exists(dir) : !current.includes(SKILL_MARK)) return

  await mkdir(dir, { recursive: true })
  for (const [name, text] of Object.entries(skill.files ?? {})) await write(join(dir, name), text)
  await write(join(dir, 'SKILL.md'), skill.text)
}

/** Убрать скилл IDE из папки; скилл человека и ссылку на чужую папку не трогать. */
const removeOwned = async (skills: string, skill: IdeSkill): Promise<void> => {
  const dir = join(skills, skill.name)
  const file = join(dir, 'SKILL.md')

  if (!(await textOf(file))?.includes(SKILL_MARK) || (await lstat(dir)).isSymbolicLink()) return

  for (const name of Object.keys(skill.files ?? {})) await rm(join(dir, name), { force: true })
  await rm(file)
  await rmdir(dir).catch(() => undefined)
}

/** Настоящий путь (ссылки раскрыты); папки ещё нет - путь как есть. */
const realOf = (path: string): Promise<string> => realpath(path).catch(() => path)

/**
 * Поставить скилл: Claude Code - всегда; Codex - в свою папку, если общая `~/.agents/skills` ещё
 * не несёт скилл с этим именем (её Codex тоже читает, а два одинаковых скилла - дубль в списке «/»).
 * Папка Codex - та же, что у Claude (ссылкой), - ей хватает записи Claude; общая папка - та же,
 * что у Codex, - это одно место, убирать из него нечего.
 */
export const installIdeSkill = async (skill: IdeSkill, places: SkillPlaces): Promise<void> => {
  await writeOwned(places.claude, skill)

  const [claude, codex, agents] = await Promise.all(
    [places.claude, places.codex, places.agents].map(realOf),
  )

  if (codex === claude) return
  if (agents === codex || !(await exists(join(places.agents, skill.name)))) {
    return writeOwned(places.codex, skill)
  }

  await removeOwned(places.codex, skill)
}
