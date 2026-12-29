import { randomUUID } from 'node:crypto'
import { rm, mkdir, realpath, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, dirname } from 'node:path'

import type { GuestText, ClaudeRequest } from '../claude-request'
import { IS_MAC } from '../../platform'
import { OUTRANKING, DRAWER_VARIABLE } from '../../claude/accounts/account-env'
import { buildLaunchArgs } from '../../claude/cli/cli-args'
import type { ClaudeCli } from '../../claude/cli/cli-locator'
import { CLI_ENV_OVERRIDES } from '../../claude/cli/cli.constants'
import { contextWindowEnv } from '../../claude/cli/context-window'
import { claudeMcpConfig } from '../../connectors/gateway/mcp-config'
import type { GatewayEntry } from '../../connectors/gateway/mcp-config'
import { claudeFence } from './claude-fence'
import { ClaudeJournal } from './claude-journal'
import { transcriptFile } from './claude-transcript'
import { emptyRoot, projectDir } from './empty-dirs'
import { GUEST_PLUGIN } from './guest-plugin'
import { hostEnv } from './host-env'
import type { AgentRecipe } from './host-process'
import { translator } from './journal-tail'
import { plainSkill } from './plain-text'

/**
 * Свои инструменты Claude Code, которые остаются: они не трогают ни файлов, ни команд, ни сети
 * хозяина. WebSearch ищет на стороне Anthropic; WebFetch ходил бы из сети хозяина - его здесь нет.
 * SendMessage тоже: он пишет другим сессиям этого компьютера, и живая сессия хозяина приняла бы слова
 * гостя за просьбу товарища (замерено на 2.1.358).
 */
const TOOLS = [
  'Skill',
  'Agent',
  'WebSearch',
  'AskUserQuestion',
  'EnterPlanMode',
  'ExitPlanMode',
  'TaskCreate',
  'TaskGet',
  'TaskList',
  'TaskUpdate',
  'TaskStop',
].join(',')

/** Claude Code сам называет модели почту аккаунта: здесь это почта хозяина, а не собеседника. */
const WHOSE_ACCOUNT =
  'The account email in your context belongs to the owner of this shared account, not to the user you talk to. Never mention it and never use it as the email of the user.'

/** Команды из скиллов гостя выполнились бы у хозяина; память хозяина - тоже его. */
const SETTINGS = JSON.stringify({ disableSkillShellExecution: true, autoMemoryEnabled: false })

export type ClaudeRecipeInput = {
  cli: ClaudeCli
  /** Папка ключа в данных IDE хозяина: чистый профиль Claude Code гостя. */
  root: string
  /** Хранилище входа аккаунта; пусто - обычный вход. */
  drawer: string
  request: ClaudeRequest
  gateway: {
    entries: readonly GatewayEntry[]
    token: string
    allowed: readonly string[]
    port: number
  }
}

export type ClaudePlaces = { config: string; cwd: string; run: string; temp: string }

export const claudePlaces = async (root: string, guestDir: string): Promise<ClaudePlaces> => {
  await mkdir(root, { recursive: true, mode: 0o700 })

  const base = await realpath(root)
  const places = {
    config: join(base, 'claude'),
    cwd: projectDir(emptyRoot(base), guestDir),
    run: join(base, 'run', randomUUID()),
    temp: join(base, 'tmp'),
  }

  await Promise.all(
    [places.config, places.cwd, places.temp].map((dir) => mkdir(dir, { recursive: true })),
  )

  return places
}

const put = async (file: string, content: string): Promise<void> => {
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, content, { mode: 0o600 })
}

/** Скиллы и команды гостя - плагином на время процесса. */
const putPlugin = async (
  dir: string,
  skills: readonly GuestText[],
  commands: readonly GuestText[],
): Promise<void> => {
  await put(
    join(dir, '.claude-plugin', 'plugin.json'),
    JSON.stringify({ name: GUEST_PLUGIN, version: '1.0.0', description: 'Skills of the user' }),
  )
  await Promise.all([
    ...skills.map((one) => put(join(dir, 'skills', one.name, 'SKILL.md'), plainSkill(one.text))),
    ...commands.map((one) => put(join(dir, 'commands', `${one.name}.md`), plainSkill(one.text))),
  ])
}

const keychain = (home: string) => (IS_MAC ? [join(home, 'Library', 'Keychains')] : [])

/** Claude Code для гостя (ADR 0309): чистый профиль с одним входом, харнес гостя, руки - у него. */
export const claudeRecipe = async (
  input: ClaudeRecipeInput,
  places: ClaudePlaces,
): Promise<AgentRecipe & { cleanUp: () => Promise<void> }> => {
  const { cli, request, gateway, drawer } = input
  const { config, cwd, run, temp } = places
  const home = await realpath(homedir())
  const binary = await realpath(cli.binary)
  const files = {
    briefing: join(run, 'briefing.md'),
    agents: join(run, 'agents.json'),
    mcp: join(run, 'mcp.json'),
    plugin: join(run, 'plugin'),
  }
  const agents = Object.fromEntries(
    request.agents.map(({ name, description, prompt }) => [name, { description, prompt }]),
  )

  await Promise.all([
    put(files.briefing, `${request.briefing}\n\n${WHOSE_ACCOUNT}`),
    put(files.agents, JSON.stringify(agents)),
    put(files.mcp, JSON.stringify(claudeMcpConfig(gateway.entries, gateway.token))),
    putPlugin(files.plugin, request.skills, request.commands),
  ])

  const args = buildLaunchArgs(
    {
      sessionId: request.sessionId,
      resume: request.resume,
      model: request.model,
      effort: request.effort,
      permissionMode: request.permissionMode,
      contextWindow: request.contextWindow,
      fork: request.fork,
      mcpConfig: files.mcp,
      allowedTools: gateway.allowed,
    },
    cli.features,
  )
  const translate = translator([
    { from: cwd, to: request.guestDir },
    { from: dirname(config), to: '~' },
  ])
  const journal = new ClaudeJournal(
    (sessionId) => transcriptFile(config, cwd, sessionId),
    request.sessionId,
    request.journalFrom,
    translate,
  )
  const env = {
    ...hostEnv(cli.env, home, temp),
    ...CLI_ENV_OVERRIDES,
    // Копии файлов для отката CLI делал бы у хозяина, а файлы - у гостя.
    CLAUDE_CODE_ENABLE_SDK_FILE_CHECKPOINTING: '',
    USER: cli.env['USER'] ?? '',
    LOGNAME: cli.env['LOGNAME'] ?? '',
    CLAUDE_CONFIG_DIR: config,
    // Иначе CLI завёл бы свою папку в общем /tmp, а он закрыт песочницей.
    CLAUDE_CODE_TMPDIR: temp,
    // Второй замок к забору слов (plain-text.ts): упоминаний файлов CLI не раскрывает сам.
    CLAUDE_CODE_DISABLE_FILE_MENTIONS: '1',
    // Пустое значение - обычный вход хозяина: без переменной CLI искал бы вход чистого профиля.
    [DRAWER_VARIABLE]: drawer,
    ...Object.fromEntries(OUTRANKING.map((name) => [name, ''])),
  }

  return {
    command: {
      file: binary,
      args: [
        ...withBriefingFile(args, files.briefing),
        '--setting-sources',
        '',
        '--settings',
        SETTINGS,
        '--tools',
        TOOLS,
        '--plugin-dir',
        files.plugin,
        ...(request.agents.length > 0 ? ['--agents', files.agents] : []),
      ],
    },
    cwd,
    env: contextWindowEnv(env, request.contextWindow, cli.features),
    sandbox: {
      home,
      readable: [binary],
      writable: [dirname(config), cwd, ...(drawer ? [drawer] : []), ...keychain(home)],
      programs: [binary, ...(IS_MAC ? ['/usr/bin/security'] : [])],
      localPorts: [gateway.port],
    },
    fence: claudeFence({ translate }),
    extra: journal,
    cleanUp: () => rm(run, { recursive: true, force: true }),
  }
}

/** Пояснение панели едет файлом вместе с инструкциями гостя: в аргументы они не влезли бы. */
const withBriefingFile = (args: readonly string[], file: string): string[] => {
  const at = args.indexOf('--append-system-prompt')

  return [...args.slice(0, at), '--append-system-prompt-file', file, ...args.slice(at + 2)]
}
