import { rm, lstat, mkdir, rmdir, rename, readFile, realpath, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

import { loginShellEnv } from '../process/shell-env'
import { claudeHome } from '../claude/history/transcript-paths'

/**
 * Скилл walkthrough на уровне пользователя (ADR 0142): «/walkthrough что показать» в чате любого
 * проекта начинает звонок с экраном и показ. Файл держит собранная IDE - пишет при каждом
 * запуске и обновляет вместе с собой; чужой скилл с тем же именем (без метки IDE) не трогает.
 */

const SKILL_NAME = 'walkthrough'

/** Метка файла IDE: по ней IDE узнаёт свой скилл и не трогает одноимённый скилл человека. */
export const SKILL_MARK =
  '<!-- Agentic Workstation keeps this skill: it rewrites the file on every start. -->'

/** Куда класть: скиллы Claude Code, Codex и общая папка `~/.agents/skills`, которую читает Codex. */
export type SkillPlaces = { claude: string; codex: string; agents: string }

/**
 * Текст скилла - один на всех провайдеров: папки бывают связаны ссылками (мост человека отдаёт
 * скиллы Claude в `~/.agents/skills`, которые читает и Codex), и каждый может прочесть чужую
 * копию. Claude подставляет просьбу в `$ARGUMENTS`, Codex - нет, поэтому сказано и словами, где
 * она. `allowed-tools` - только у Claude: без вопроса start идёт лишь из скилла.
 */
export const walkthroughSkill = (): string =>
  [
    '---',
    `name: ${SKILL_NAME}`,
    'description: Show the user something on their screen in a voice call - an app, a page, a feature or work just done. Use only when the user runs /walkthrough; the text after it says what to show.',
    'argument-hint: <what to show>',
    'disable-model-invocation: true',
    'allowed-tools: mcp__walkthrough__start',
    '---',
    '',
    SKILL_MARK,
    '',
    '# Walkthrough',
    '',
    'The user asked you to show them something on their screen and by voice. What to show is the text they wrote after /walkthrough: $ARGUMENTS',
    '',
    '1. Call the start tool of the walkthrough server. It starts a voice call with the screen in this chat: from then on everything you write is spoken.',
    '2. If it refuses, tell the user in the chat in one or two sentences what to do (its answer says what) and stop.',
    '3. If the call is on, follow its answer and the walkthrough server rules: one short sentence of what you show, then show it with highlight. If they wrote nothing after /walkthrough, ask with the ask tool what to show.',
    "4. When the showing is done, call finish and wrap up in a sentence or two. The IDE hangs up after 5 seconds of the user's silence; never hang up yourself.",
    '',
    'No walkthrough server in this session - Walkthrough is not available here: it works in Agentic Workstation chats of a project with the Walkthrough, Computer Use and Browser connectors. Say so in the chat.',
    '',
  ].join('\n')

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

const exists = (path: string): Promise<boolean> =>
  lstat(path).then(
    () => true,
    () => false,
  )

const textOf = (path: string): Promise<string | null> => readFile(path, 'utf8').catch(() => null)

/** Записать скилл, если на его месте ничего нет или там скилл IDE; одинаковый - не трогать. */
const writeOwned = async (skills: string, text: string): Promise<void> => {
  const dir = join(skills, SKILL_NAME)
  const file = join(dir, 'SKILL.md')
  const current = await textOf(file)

  if (current === text) return
  // Папка или ссылка без нашего файла - скилл человека (или ссылка его моста): не наше.
  if (current === null ? await exists(dir) : !current.includes(SKILL_MARK)) return

  await mkdir(dir, { recursive: true })
  await writeFile(`${file}.tmp`, text)
  await rename(`${file}.tmp`, file)
}

/** Убрать скилл IDE из папки; скилл человека и ссылку на чужую папку не трогать. */
const removeOwned = async (skills: string): Promise<void> => {
  const dir = join(skills, SKILL_NAME)
  const file = join(dir, 'SKILL.md')

  if (!(await textOf(file))?.includes(SKILL_MARK) || (await lstat(dir)).isSymbolicLink()) return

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
export const installWalkthroughSkill = async (places: SkillPlaces): Promise<void> => {
  const text = walkthroughSkill()

  await writeOwned(places.claude, text)

  const [claude, codex, agents] = await Promise.all(
    [places.claude, places.codex, places.agents].map(realOf),
  )

  if (codex === claude) return
  if (agents === codex || !(await exists(join(places.agents, SKILL_NAME)))) {
    return writeOwned(places.codex, text)
  }

  await removeOwned(places.codex)
}
