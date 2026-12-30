import { spawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import { rm, mkdtemp, readdir, readFile, realpath } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir, homedir } from 'node:os'
import { join } from 'node:path'

import { EXTENSION_ID } from '@agentic-workstation/browser-protocol/extension-id'
import type { HostChannel } from '@agentic-workstation/browser-protocol/protocol'

import { BrowserHub } from '../browser-hub'
import { installBridge } from '../native-host-install'
import { buildNativeHost } from '../../../../native-host.vite'

const ROOT = join(import.meta.dirname, '../../../..')

/** Собранное расширение; переменная - другая его сборка (совместимость со старой). */
const EXTENSION =
  process.env['AGENTIC_WORKSTATION_BROWSER_E2E_EXTENSION'] ??
  join(ROOT, '../browser-extension/dist')

const CHANNELS = ['installed', 'dev'] as const

export const findChromium = async (): Promise<string | null> => {
  const cache = join(homedir(), 'Library/Caches/ms-playwright')
  const builds = existsSync(cache)
    ? (await readdir(cache)).filter((name) => /^chromium-\d+$/.test(name)).sort()
    : []

  return (
    builds
      .reverse()
      .map((build) =>
        join(
          cache,
          build,
          'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
        ),
      )
      .find((binary) => existsSync(binary)) ?? null
  )
}

export const until = async (
  what: string,
  done: () => boolean | Promise<boolean>,
  timeoutMs = 30_000,
) => {
  for (const deadline = Date.now() + timeoutMs; !(await done());) {
    if (Date.now() > deadline) throw new Error(`${what}: не дождались`)

    await new Promise((resolve) => setTimeout(resolve, 100))
  }
}

type Answer = { result?: unknown; error?: { message: string } }

type Socketed = {
  send: <T>(method: string, params?: object, sessionId?: string) => Promise<T>
  close: () => void
}

const cdpOf = async (profile: string): Promise<Socketed> => {
  const port = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]
  const version = (await (await fetch(`http://127.0.0.1:${port}/json/version`)).json()) as {
    webSocketDebuggerUrl: string
  }
  const socket = new WebSocket(version.webSocketDebuggerUrl)
  const waiting = new Map<number, (message: Answer) => void>()
  let id = 0

  await new Promise((resolve) => socket.addEventListener('open', resolve, { once: true }))
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(String(event.data)) as Answer & { id?: number }

    waiting.get(message.id ?? -1)?.(message)
  })

  return {
    send: <T>(method: string, params: object = {}, sessionId?: string) =>
      new Promise<T>((resolve, reject) => {
        const mine = ++id

        waiting.set(mine, ({ result, error }) => {
          waiting.delete(mine)
          if (error) reject(new Error(`${method}: ${error.message}`))
          else resolve(result as T)
        })
        socket.send(JSON.stringify({ id: mine, method, params, ...(sessionId && { sessionId }) }))
      }),
    close: () => socket.close(),
  }
}

/**
 * Живой Chromium с расширением, native host и двумя IDE (установленная и dev) - для сквозных
 * проверок группы вкладок (ADR 0273). «Человек» действует из сервис-воркера расширения: API вкладок
 * у него тот же, что стоит за щелчками в полосе вкладок. flags - ключи запуска сверх обычных. null -
 * Chromium не просили или его нет.
 */
export const liveChrome = async (...flags: string[]) => {
  const binary = process.env['AGENTIC_WORKSTATION_BROWSER_E2E'] ? await findChromium() : null

  if (!binary || !existsSync(join(EXTENSION, 'manifest.json'))) return null

  const dir = await realpath(await mkdtemp(join(tmpdir(), 'aw-groups-')))
  const socketDir = await mkdtemp('/tmp/aw-')
  const profile = join(dir, 'profile')
  const hostJs = await buildNativeHost(ROOT, join(dir, 'host-build'))
  const hubs = {} as Record<HostChannel, BrowserHub>
  const socketOf = (channel: HostChannel) => join(socketDir, `${channel}.sock`)
  /** Поднять сторону IDE канала: сокет, к которому расширение подключается само. */
  const startIde = async (channel: HostChannel) => {
    hubs[channel] = new BrowserHub({ channel, ideVersion: 'e2e', extensionBuild: () => null })
    await hubs[channel].start(socketOf(channel))
  }
  const server = createServer((request, response) => {
    // Страница помнит, показывали ли её: так проверяется, что вкладку проверки никто не открывал.
    const leaving = request.url?.includes('unsaved')
      ? `addEventListener('beforeunload', (event) => { event.preventDefault(); event.returnValue = 'x' })`
      : ''

    response.writeHead(200, { 'Content-Type': 'text/html' })
    response.end(`<!doctype html><title>${request.url}</title><input aria-label="Name">
      <script>window.shown = !document.hidden
      document.addEventListener('visibilitychange', () => { window.shown ||= !document.hidden })
      ${leaving}</script>`)
  })
  let browser: ChildProcess | null = null
  let connection: Socketed | null = null

  const cdp = (): Socketed => {
    if (!connection) throw new Error('Chromium не запущен')

    return connection
  }

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))

  for (const channel of CHANNELS) {
    await installBridge(
      { hostJs, extensionDir: EXTENSION },
      {
        channel,
        socketPath: socketOf(channel),
        hostDir: join(dir, `native-host-${channel}`),
        extensionDir: join(dir, 'chrome-extension'),
        legacyExtensionDir: null,
        restartsFile: join(dir, 'restarts.json'),
      },
      process.execPath,
      [join(profile, 'NativeMessagingHosts')],
    )
    await startIde(channel)
  }

  const isUp = () => CHANNELS.every((channel) => hubs[channel].profiles().length > 0)
  const isDown = () => CHANNELS.every((channel) => !hubs[channel].profiles().length)

  const start = async (...args: string[]) => {
    await rm(join(profile, 'DevToolsActivePort'), { force: true })
    browser = spawn(
      binary,
      [
        '--headless=new',
        '--remote-debugging-port=0',
        '--window-size=900,700',
        `--user-data-dir=${profile}`,
        `--load-extension=${join(dir, 'chrome-extension')}`,
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-component-update',
        ...flags,
        ...args,
      ],
      { stdio: 'ignore' },
    )
    await until('расширение', isUp)
    connection = await cdpOf(profile)
  }

  const stop = async () => {
    const child = browser

    if (!child || child.exitCode !== null) return

    const exited = new Promise((resolve) => child.once('exit', resolve))
    const timer = setTimeout(() => child.kill('SIGKILL'), 5000)

    // Обычный выход: Chrome успевает записать окна, которые вернёт после перезапуска.
    await connection?.send('Browser.close').catch(() => undefined)
    connection?.close()
    await exited
    clearTimeout(timer)
  }

  const targetOf = async (isIt: (target: { type: string; url: string }) => boolean) => {
    const { targetInfos } = await cdp().send<{
      targetInfos: { targetId: string; type: string; url: string }[]
    }>('Target.getTargets')

    return targetInfos.find(isIt)?.targetId
  }
  const workerId = () =>
    targetOf(
      ({ type, url }) =>
        type === 'service_worker' && url === `chrome-extension://${EXTENSION_ID}/background.js`,
    )

  /** Подключиться к цели мимо расширения на время одной работы. */
  const inTarget = async <T>(
    targetId: string | undefined,
    work: (sessionId: string) => Promise<T>,
  ): Promise<T> => {
    const { sessionId } = await cdp().send<{ sessionId: string }>('Target.attachToTarget', {
      targetId,
      flatten: true,
    })

    try {
      return await work(sessionId)
    } finally {
      await cdp().send('Target.detachFromTarget', { sessionId })
    }
  }

  /** Выполнить в сервис-воркере расширения: там chrome.tabs, tabGroups и windows. */
  const inWorker = async <T>(expression: string): Promise<T> =>
    inTarget(await workerId(), async (sessionId) => {
      const { result, exceptionDetails } = await cdp().send<{
        result: { value: T }
        exceptionDetails?: { exception?: { description?: string } }
      }>(
        'Runtime.evaluate',
        {
          expression: `(async () => { ${expression} })()`,
          awaitPromise: true,
          returnByValue: true,
        },
        sessionId,
      )

      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? expression)

      return result.value
    })

  /** Выполнить в самой странице по этому адресу, мимо инструментов агента. */
  const inPage = async <T>(url: string, body: string): Promise<T> =>
    inTarget(
      await targetOf((target) => target.type === 'page' && target.url.startsWith(url)),
      async (sessionId) => {
        const { result, exceptionDetails } = await cdp().send<{
          result: { value: T }
          exceptionDetails?: { exception?: { description?: string } }
        }>(
          'Runtime.evaluate',
          { expression: `(() => { ${body} })()`, returnByValue: true },
          sessionId,
        )

        if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? body)

        return result.value
      },
    )

  await start('about:blank')

  return {
    hubs,
    inWorker,
    inPage,
    base: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    /** Заморозить вкладку, как Chrome замораживает фоновые: сам он ждёт пять минут. */
    freeze: async (url: string) =>
      inTarget(await targetOf((target) => target.url === url), async (sessionId) => {
        await cdp().send('Page.setWebLifecycleState', { state: 'frozen' }, sessionId)
      }),
    /** IDE упала и поднялась: сессии в её памяти пропали, вкладок никто не закрывал. */
    restartIde: async (channel: HostChannel, attach: () => void) => {
      await hubs[channel].stop()
      await startIde(channel)
      // Агент новой IDE слушает связь до того, как расширение вернётся: первая сводка - его.
      attach()
      await until('возврат расширения', () => hubs[channel].profiles().length > 0)
    },
    /**
     * Сервис-воркер погас и поднялся: память расширения пропала, хранилище осталось - то же, что
     * при перезагрузке на новую сборку. Саму chrome.runtime.reload() проверяет
     * browser-update.e2e.test.ts: расширение из командной строки Chromium после неё не возвращает.
     */
    restartWorker: async () => {
      await cdp().send('Target.closeTarget', { targetId: await workerId() })
      await until('отключение', isDown)

      // Будит воркер любое событие вкладок.
      const { targetId } = await cdp().send<{ targetId: string }>('Target.createTarget', {
        url: 'about:blank',
        background: true,
      })

      await cdp().send('Target.closeTarget', { targetId })
      await until('возврат расширения', isUp)
    },
    /** Человек перезапустил Chrome, и тот вернул окна. */
    restart: async () => {
      await stop()
      await until('отключение', isDown)
      await start('--restore-last-session')
    },
    close: async () => {
      await stop()
      for (const channel of CHANNELS) await hubs[channel].stop()
      await new Promise((resolve) => server.close(resolve))
      await rm(dir, { recursive: true, force: true })
      await rm(socketDir, { recursive: true, force: true })
    },
  }
}

export type LiveChrome = NonNullable<Awaited<ReturnType<typeof liveChrome>>>
