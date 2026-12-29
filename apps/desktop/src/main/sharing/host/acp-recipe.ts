import { createHash } from 'node:crypto'
import { cp, rm, link, mkdir, symlink, realpath, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

import type { AcpRequest } from '../acp-request'
import { IS_MAC, IS_WINDOWS } from '../../platform'
import type { AcpCli } from '../../acp/acp-agent'
import { atLeast } from '../../acp/acp-locator'
import { kimiProfileText } from '../../kimi/kimi-profile'
import type { GatewayEntry } from '../../connectors/gateway/mcp-config'
import { acpFence } from './acp-fence'
import { emptyRoot, projectDir } from './empty-dirs'
import { hostEnv } from './host-env'
import type { TurnWatch, AgentRecipe } from './host-process'
import { HostRefusal } from './host-refusal'
import { translator } from './journal-tail'
import { kimiTurns } from './kimi-turns'

export type AcpProviderId = 'kimi' | 'antigravity'

export type AcpRecipeInput = {
  provider: AcpProviderId
  cli: AcpCli
  /** Своя папка агента у IDE хозяина: в ней вход Kimi. */
  ownHome: string
  /** Папка ключа в данных IDE хозяина. */
  root: string
  request: AcpRequest
  gateway: { entries: readonly GatewayEntry[]; token: string; ports: readonly number[] }
}

type Places = { root: string; home: string; hostDir: string; temp: string }

/** Что у агента своё: окружение, аргументы и что из домашней папки хозяина ему открыть. */
type Setup = {
  args: string[]
  env: Record<string, string>
  writable: string[]
  readable: string[]
  programs: string[]
  /** Указания гостя полями сессии; пусто - они уже в профиле. */
  instructions: Record<string, unknown>
  turn?: TurnWatch
}

/** Ждать ответ инструмента: за ним бывает человек, который ещё решает. */
const TOOL_TIMEOUT_MS = 24 * 60 * 60_000

/**
 * Инструменты Kimi, которым не нужен компьютер хозяина. Файлы, команды, сеть, помощники и расписания
 * сюда не входят: всё это у гостя, его серверами MCP.
 */
const KIMI_TOOLS = ['mcp__*', 'WebSearch', 'TodoList', 'AskUserQuestion', 'ExitPlanMode']

/** Файлы и папки входа Kimi: токен обновляет сам Kimi, поэтому копия разошлась бы с хозяином. */
const KIMI_SIGN_IN = ['credentials', 'oauth']

const KIMI_FACTS = ['device_id', 'region.json']

const linkTo = async (source: string, target: string): Promise<void> => {
  await rm(target, { recursive: true, force: true })
  await symlink(source, target, IS_WINDOWS ? 'junction' : undefined).catch(() =>
    link(source, target),
  )
}

const kimiSetup = async (
  { cli, ownHome, request }: AcpRecipeInput,
  { home }: Places,
): Promise<Setup> => {
  const own = await realpath(ownHome).catch(() => null)

  if (!own) throw new HostRefusal('Kimi Code is not signed in on the other computer.')

  await cp(join(own, 'config.toml'), join(home, 'config.toml')).catch(() => {
    throw new HostRefusal('Kimi Code is not signed in on the other computer.')
  })

  for (const name of KIMI_SIGN_IN) {
    await mkdir(join(own, name), { recursive: true })
    await linkTo(join(own, name), join(home, name))
  }

  for (const name of KIMI_FACTS) {
    await cp(join(own, name), join(home, name)).catch(() => undefined)
  }

  await mkdir(join(home, 'agents'), { recursive: true })
  // Каталогу истории указаний не дают: профиль рядом - у чата этого же проекта, и он остаётся.
  await writeFile(join(home, 'agents', 'agent.md'), kimiProfileText(request.briefing, KIMI_TOOLS), {
    flag: request.briefing ? 'w' : 'wx',
  }).catch((error: unknown) => {
    if (request.briefing) throw error
  })

  return {
    args: ['acp'],
    env: {
      KIMI_CODE_HOME: home,
      KIMI_MCP_TOOL_TIMEOUT_MS: String(TOOL_TIMEOUT_MS),
      // На Windows Kimi без Git Bash не открывает сессию, хотя команд у него здесь нет.
      ...(cli.env['KIMI_SHELL_PATH'] && { KIMI_SHELL_PATH: cli.env['KIMI_SHELL_PATH'] }),
    },
    writable: KIMI_SIGN_IN.map((name) => join(own, name)),
    readable: [],
    programs: [],
    instructions: {},
    turn: kimiTurns(home),
  }
}

/** Свои инструменты Antigravity у хозяина закрыты правилами; коннекторы гостя - открыты. */
const ANTIGRAVITY_SETTINGS = {
  permissions: {
    allow: ['mcp(*)'],
    deny: [
      'command(*)',
      'read_file(*)',
      'write_file(*)',
      'read_url(*)',
      'execute_url(*)',
      'download_url(*)',
    ],
  },
}

const antigravitySetup = async (
  { cli, request }: AcpRecipeInput,
  { home }: Places,
): Promise<Setup> => {
  // Правила Antigravity - его собственные, и второго ряда обороны на Windows под ними нет.
  if (!IS_MAC) throw new HostRefusal('Antigravity can be shared only from a Mac.')

  const settings = join(home, 'antigravity-cli')

  await mkdir(settings, { recursive: true })
  await writeFile(join(settings, 'settings.json'), JSON.stringify(ANTIGRAVITY_SETTINGS))

  return {
    args: [
      'acp',
      '--gemini-dir',
      home,
      ...(atLeast(cli.version, '1.6.0') ? ['--include-default-customizations=false'] : []),
    ],
    env: {},
    // Вход Google лежит в связке ключей, и достаёт его системная программа.
    writable: [join(await realpath(homedir()), 'Library', 'Keychains')],
    readable: [],
    programs: ['/usr/bin/security'],
    instructions: request.briefing
      ? { _meta: { antigravity: { systemPrompt: { append: request.briefing } } } }
      : {},
  }
}

const SETUPS = { kimi: kimiSetup, antigravity: antigravitySetup } as const

const hashOf = (path: string): string =>
  createHash('sha256').update(path).digest('hex').slice(0, 24)

/**
 * Своя папка агента - на проект гостя: указания Kimi берёт только с диска, и у двух проектов они
 * затирали бы друг друга.
 */
const placesOf = async ({ provider, root, request }: AcpRecipeInput): Promise<Places> => {
  await mkdir(root, { recursive: true, mode: 0o700 })

  const base = await realpath(root)
  const places = {
    root: base,
    home: join(base, provider, hashOf(request.guestDir)),
    hostDir: emptyRoot(base),
    temp: join(base, 'tmp'),
  }

  await Promise.all(
    [places.home, places.hostDir, places.temp].map((dir) => mkdir(dir, { recursive: true })),
  )

  return places
}

const preparing = new Map<string, Promise<unknown>>()

/** Вкладки одного проекта поднимаются разом, а папка агента у них одна: готовит её каждая по очереди. */
const inTurn = <T>(home: string, work: () => Promise<T>): Promise<T> => {
  const next = (preparing.get(home) ?? Promise.resolve()).catch(() => undefined).then(work)

  preparing.set(home, next)

  return next
}

/** Kimi Code и Antigravity для гостя (ADR 0309): чистая папка с одним входом, руки - у гостя. */
export const acpRecipe = async (input: AcpRecipeInput): Promise<AgentRecipe> => {
  const { cli, gateway, provider } = input
  const places = await placesOf(input)
  const setup = await inTurn(places.home, () => SETUPS[provider](input, places))
  const home = await realpath(homedir())
  const binary = await realpath(cli.binary)

  return {
    command: { file: binary, args: setup.args },
    cwd: places.hostDir,
    ...(setup.turn && { turn: setup.turn }),
    env: {
      ...hostEnv(cli.env, IS_MAC && provider === 'antigravity' ? home : places.root, places.temp),
      USER: cli.env['USER'] ?? '',
      LOGNAME: cli.env['LOGNAME'] ?? '',
      ...setup.env,
    },
    sandbox: {
      home,
      readable: [binary, ...setup.readable],
      writable: [places.root, places.hostDir, ...setup.writable],
      programs: [binary, ...setup.programs],
      localPorts: gateway.ports,
    },
    fence: acpFence({
      root: places.root,
      dirFor: (guestDir) => projectDir(places.hostDir, guestDir),
      servers: gateway.entries.map(({ name, url }) => ({
        type: 'http' as const,
        name,
        url,
        headers: [{ name: 'Authorization', value: `Bearer ${gateway.token}` }],
      })),
      instructions: setup.instructions,
      translate: (projects) =>
        translator([
          ...[...projects].map(([from, to]) => ({ from, to })),
          { from: places.root, to: '~' },
          { from: home, to: '~' },
        ]),
    }),
  }
}
