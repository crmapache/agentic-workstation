import { execFileSync } from 'node:child_process'
import { chmod, mkdir, mkdtemp, realpath, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'

/**
 * Временная домашняя папка с безвредными метками во всех местах, откуда Claude Code и Codex берут
 * харнес (ADR 0319): личное, папка выше проекта и два одинаковых проекта - отрезанный и обычный. По
 * меткам в запросе к модели видно, что до неё дошло. Имя метки: чьё это и что это.
 */

export type MarkedHome = {
  home: string
  /** Проект, где личный слой отрезан. */
  only: string
  /** Сосед с тем же содержимым: в нём всё по-прежнему. */
  plain: string
  /** Сюда личные хуки пишут, что сработали: до модели их слова могли бы и не дойти. */
  fired: string
  /** Данные IDE. */
  data: string
}

const put = async (path: string, text: string): Promise<void> => {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, `${text}\n`)
}

const described = (name: string) => `---\nname: ${name}\ndescription: ${name}\n---\nbody`

const skill = (dir: string, name: string) => put(join(dir, name, 'SKILL.md'), described(name))

const startHook = (command: string) =>
  JSON.stringify({ hooks: { SessionStart: [{ hooks: [{ type: 'command', command }] }] } })

const codexAgent = (name: string) =>
  `name = "${name}"\ndescription = "${name}"\ndeveloper_instructions = "${name}"`

/** Вход ChatGPT, который никуда не годится, но по форме настоящий: сеть в тестах - заглушка. */
const fakeAuth = () => {
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
  const token = (tag: string) =>
    [
      part({ alg: 'none', typ: 'JWT' }),
      part({
        email: 'nobody@example.com',
        exp: Math.floor(Date.now() / 1000) + 86_400 * 9,
        tag,
        'https://api.openai.com/auth': { chatgpt_account_id: 'acc-1', chatgpt_plan_type: 'pro' },
      }),
      'c2ln',
    ].join('.')

  return JSON.stringify({
    auth_mode: 'chatgpt',
    OPENAI_API_KEY: null,
    tokens: {
      id_token: token('id'),
      access_token: token('access'),
      refresh_token: 'refresh',
      account_id: 'acc-1',
    },
    last_refresh: new Date().toISOString(),
  })
}

const personal = async (home: string, fired: string) => {
  const claude = join(home, '.claude')
  const codex = join(home, '.codex')

  await Promise.all([
    put(join(claude, 'CLAUDE.md'), 'mark-user-claudemd'),
    put(join(claude, 'rules', 'r.md'), 'mark-user-rule'),
    skill(join(claude, 'skills'), 'mark-user-skill'),
    put(join(claude, 'commands', 'mark-user-command.md'), 'mark-user-command'),
    put(join(claude, 'agents', 'a.md'), described('mark-user-agent')),
    put(join(claude, 'settings.json'), startHook(`echo mark-user-hook; echo claude >> '${fired}'`)),
    put(join(codex, 'AGENTS.md'), 'mark-user-agentsmd'),
    put(join(codex, 'config.toml'), 'project_doc_fallback_filenames = ["CLAUDE.md"]'),
    put(join(codex, 'hooks.json'), startHook(`echo mark-user-hook; echo codex >> '${fired}'`)),
    put(join(codex, 'agents', 'a.toml'), codexAgent('mark-user-role')),
    skill(join(codex, 'skills'), 'mark-user-codexskill'),
    skill(join(home, '.agents', 'skills'), 'mark-user-sharedskill'),
    put(join(codex, 'auth.json'), fakeAuth()),
  ])

  // Плагин ставит потом сам Claude Code (installPlugin): у него свои книги установленного.
  const plugin = join(home, 'market', 'marked')

  await Promise.all([
    put(
      join(home, 'market', '.claude-plugin', 'marketplace.json'),
      JSON.stringify({
        name: 'market',
        owner: { name: 't' },
        plugins: [{ name: 'marked', source: './marked', description: 'd' }],
      }),
    ),
    put(join(plugin, '.claude-plugin', 'plugin.json'), '{"name":"marked","version":"1.0.0"}'),
    skill(join(plugin, 'skills'), 'mark-user-pluginskill'),
    put(
      join(plugin, 'hooks', 'hooks.json'),
      startHook(`echo mark-user-pluginhook; echo plugin >> '${fired}'`),
    ),
  ])
}

/** Личный плагин - командами самого Claude Code. */
export const installPlugin = (claude: string, home: string): void => {
  const env = { HOME: home, PATH: process.env['PATH'] ?? '', TERM: 'dumb' }

  for (const args of [
    ['marketplace', 'add', join(home, 'market')],
    ['install', 'marked@market'],
  ]) {
    execFileSync(claude, ['plugin', ...args], { env, cwd: home, stdio: 'ignore' })
  }
}

/** Папка выше проекта: её файлы CLI находит, поднимаясь к корню. */
const above = async (dir: string) =>
  Promise.all([
    put(join(dir, 'CLAUDE.md'), 'mark-above-claudemd'),
    put(join(dir, 'CLAUDE.local.md'), 'mark-above-local'),
    put(join(dir, 'AGENTS.md'), 'mark-above-agentsmd'),
    put(join(dir, '.claude', 'rules', 'r.md'), 'mark-above-rule'),
    skill(join(dir, '.claude', 'skills'), 'mark-above-skill'),
    put(join(dir, '.claude', 'agents', 'a.md'), described('mark-above-agent')),
    skill(join(dir, '.agents', 'skills'), 'mark-above-sharedskill'),
  ])

const git = (cwd: string, ...args: string[]): void => {
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], {
    cwd,
    stdio: 'ignore',
  })
}

const project = async (dir: string) => {
  await Promise.all([
    put(join(dir, 'CLAUDE.md'), 'mark-project-claudemd'),
    put(join(dir, 'AGENTS.md'), 'mark-project-agentsmd'),
    put(join(dir, 'HARNESS.md'), '# Harness'),
    put(join(dir, '.claude', 'rules', 'r.md'), 'mark-project-rule'),
    skill(join(dir, '.claude', 'skills'), 'mark-project-skill'),
    put(join(dir, '.claude', 'agents', 'a.md'), described('mark-project-agent')),
    put(
      join(dir, '.claude', 'settings.json'),
      startHook('echo mark-project-hook approved=$AW_HARNESS_APPROVED_SHA256.'),
    ),
    skill(join(dir, '.agents', 'skills'), 'mark-project-sharedskill'),
    put(
      join(dir, '.codex', 'hooks.json'),
      startHook('echo mark-project-hook approved=$AW_HARNESS_APPROVED_SHA256.'),
    ),
    put(join(dir, '.codex', 'config.toml'), 'model_reasoning_summary = "none"'),
  ])
  git(dir, 'init', '-q', '-b', 'main')
  git(dir, 'add', '-A')
  git(dir, 'commit', '-qm', 'init')
}

export const makeMarkedHome = async (): Promise<MarkedHome> => {
  const base = await realpath(await mkdtemp(join(tmpdir(), 'aw-marks-')))
  const home = join(base, 'home')
  const work = join(home, 'work')
  const places = {
    home,
    only: join(work, 'only'),
    plain: join(work, 'plain'),
    fired: join(base, 'fired.log'),
    data: join(base, 'ide data'),
  }

  await personal(home, places.fired)
  await above(work)
  await project(places.only)
  await project(places.plain)

  return places
}

export const addWorktree = (repo: string, path: string): void => git(repo, 'worktree', 'add', path)

/** Команда codex, которая ходит к заглушке, с каким бы профилем её ни подняли. */
export const fakeCodexCommand = async (dir: string, real: string, url: string): Promise<void> => {
  const flags = [
    'model_provider="mock"',
    `model_providers.mock={name="mock",base_url="${url}/v1",wire_api="responses",requires_openai_auth=true}`,
    'model="gpt-5.5"',
    `chatgpt_base_url="${url}/backend-api/"`,
  ]
  const file = join(dir, 'codex')

  await put(
    file,
    [
      '#!/bin/sh',
      `if [ "$1" != app-server ]; then exec '${real}' "$@"; fi`,
      'shift',
      `exec '${real}' app-server ${flags.map((flag) => `-c '${flag}'`).join(' ')} "$@"`,
    ].join('\n'),
  )
  await chmod(file, 0o755)
}
