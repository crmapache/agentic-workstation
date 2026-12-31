import { rm, link, stat, mkdir, symlink, realpath, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

import { IS_WINDOWS } from '../../platform'
import type { Environment } from '../../process/shell-env'
import { GUEST_ENVIRONMENT } from './codex-environment'
import { codexFence } from './codex-fence'
import { CodexJournal } from './codex-journal'
import type { NativeCodex } from './codex-native'
import { emptyRoot, projectDir } from './empty-dirs'
import { hostEnv } from './host-env'
import type { AgentRecipe } from './host-process'
import { HostRefusal } from './host-refusal'

export type CodexRecipeInput = {
  codex: NativeCodex
  env: Environment
  /** Папка ключа в данных IDE хозяина: чистый профиль Codex гостя, между запусками один. */
  root: string
  /** Вход аккаунта, которым делятся (`auth.json`). */
  authFile: string
  /** Туннель к исполнителю команд гостя и ключ к нему; null - процесс только отвечает на вопросы. */
  hands: { port: number; token: string } | null
  /** Коннекторы гостя: флаги серверов на туннель к его шлюзу и переменная с ключом. */
  connectors: { args: readonly string[]; env: Environment; ports: readonly number[] }
  /** Поток, который гость продолжает: докуда он его знает, в байтах журнала у хозяина. */
  journal: { threadId: string; from: number } | null
}

/**
 * Вход - ссылкой, а не копией: Codex обновляет токен и пишет его обратно, и у копии с хозяином
 * разошлись бы токены - один из двоих вылетел бы из аккаунта.
 */
const linkAuth = async (source: string, target: string): Promise<void> => {
  if (await isSameFile(source, target)) return

  await rm(target, { force: true })
  await (IS_WINDOWS ? link(source, target) : symlink(source, target)).catch((error: unknown) => {
    console.warn('[sharing] вход Codex не связался с профилем гостя', error)

    // Жёсткая ссылка не ложится на другой диск, а копия входа выбросила бы одного из двоих.
    throw new HostRefusal('Codex on the other computer keeps its sign-in on another disk.')
  })
}

/** Ссылка уже ведёт на этот файл: на Windows Codex мог заменить файл, и старая ссылка отстала. */
const isSameFile = async (source: string, target: string): Promise<boolean> => {
  const [from, to] = await Promise.all([stat(source), stat(target).catch(() => null)])

  return to !== null && from.ino === to.ino && from.dev === to.dev
}

const preparing = new Map<string, Promise<void>>()

/** Чаты и каталог гостя поднимаются разом, а профиль у ключа один: готовит его первый. */
const prepareHome = (home: string, authFile: string): Promise<void> => {
  const next = (preparing.get(home) ?? Promise.resolve())
    .catch(() => undefined)
    .then(async () => {
      await linkAuth(authFile, join(home, 'auth.json'))
      await writeFile(join(home, 'environments.toml'), ENVIRONMENTS)
    })

  preparing.set(home, next)

  return next
}

/** Папки ключа у хозяина: профиль Codex, пустые папки проектов и временное. */
export const codexPlaces = async (inputRoot: string) => {
  await mkdir(inputRoot, { recursive: true, mode: 0o700 })

  const root = await realpath(inputRoot)
  const places = {
    root,
    home: join(root, 'codex'),
    hostDir: emptyRoot(root),
    temp: join(root, 'tmp'),
  }

  await Promise.all(
    [places.home, places.hostDir, places.temp].map((dir) => mkdir(dir, { recursive: true })),
  )

  return places
}

/**
 * Местного окружения у Codex нет вовсе. Компьютер гостя называет каждому процессу просьба хозяина
 * (opening), а не этот файл: файл у разговоров ключа один, а исполнители у них разные.
 */
const ENVIRONMENTS = 'include_local = false\n'

/** Codex для гостя (ADR 0309): чистый профиль с одним входом, команды и файлы - у гостя. */
export const codexRecipe = async (input: CodexRecipeInput): Promise<AgentRecipe> => {
  const { codex, hands } = input

  const { root, home, hostDir, temp } = await codexPlaces(input.root)
  const authFile = await realpath(input.authFile)
  const dirFor = (guestDir: string) => projectDir(hostDir, guestDir)

  await prepareHome(home, authFile)

  const fence = codexFence({ hostDir, dirFor, root, hasHands: hands !== null })

  return {
    // Приложения ChatGPT и плагины аккаунта - харнес хозяина: гостю не достаются.
    command: {
      file: codex.binary,
      args: ['app-server', '--disable', 'apps', '--disable', 'plugins', ...input.connectors.args],
    },
    cwd: hostDir,
    env: { ...hostEnv(input.env, root, temp), CODEX_HOME: home, ...input.connectors.env },
    sandbox: {
      home: await realpath(homedir()),
      readable: [codex.root],
      writable: [root, hostDir, authFile],
      programs: codex.programs,
      localPorts: [...(hands ? [hands.port] : []), ...input.connectors.ports],
    },
    fence,
    extra: new CodexJournal(home, input.journal, fence.translate),
    opening: hands && {
      after: 'initialized',
      request: {
        id: 'aw-hands',
        method: 'environment/add',
        params: {
          environmentId: GUEST_ENVIRONMENT,
          execServerUrl: `ws://127.0.0.1:${hands.port}`,
          authBearerToken: hands.token,
        },
      },
    },
  }
}
