import { spawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import { cp, rm, mkdtemp, readFile, realpath, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Readable, Writable } from 'node:stream'

import { it, expect, afterAll, describe, beforeAll } from 'vitest'

import type { LivePicture } from '@agentic-workstation/live-view/view'

import { buildNativeHost } from '../../../native-host.vite'
import { BrowserAgent } from './browser-agent'
import { BrowserLive } from './browser-live'
import { BrowserRuntime } from './browser-runtime'
import { extensionBuildIn } from './native-host-install'
import { callOf } from './__fixtures__/fake-hub'
import { until, findChromium } from './__fixtures__/live-chrome'

/**
 * IDE обновилась, а Chrome человека всё это время открыт (ADR 0040): расширение само берёт новую сборку,
 * и новое в ней работает - здесь это кадры живой картинки (ADR 0310), которых прежняя сборка не шлёт.
 *
 *   pnpm --filter @agentic-workstation/browser-extension build
 *   AGENTIC_WORKSTATION_BROWSER_E2E=1 pnpm --filter @agentic-workstation/desktop exec vitest run src/main/browser/browser-update.e2e.test.ts
 *
 * Расширение ставится, как у человека, - «Load unpacked» (CDP `Extensions.loadUnpacked`): поставленное
 * ключом командной строки Chromium после `chrome.runtime.reload()` не возвращает.
 */

const ROOT = join(import.meta.dirname, '../../..')
const DIST = join(ROOT, '../browser-extension/dist')
const OLD_BUILD = 'aaaaaaaaaaaa'

const chromium = process.env['AGENTIC_WORKSTATION_BROWSER_E2E'] ? await findChromium() : null
const ready = Boolean(chromium && existsSync(join(DIST, 'manifest.json')))

/** Прежняя сборка: другой номер, и о кадрах трансляции она не знает. */
const makeOld = async (dir: string): Promise<void> => {
  await cp(DIST, dir, { recursive: true })

  const build = (await extensionBuildIn(DIST)) ?? ''
  const edit = async (file: string, change: (text: string) => string) =>
    writeFile(join(dir, file), change(await readFile(join(dir, file), 'utf8')))

  await edit('build.json', (text) => text.replace(build, OLD_BUILD))
  await edit('manifest.json', (text) => text.replace(build, OLD_BUILD))
  await edit('background.js', (text) => text.replace('Page.screencastFrame', 'Page.unknownEvent'))
}

type Answer = { id?: number; result?: unknown; error?: { message: string } }

/** Отладка браузера по каналу: `Extensions.*` Chromium пускает только через него. */
const pipeOf = (child: ChildProcess) => {
  const input = child.stdio[3] as Writable
  const output = child.stdio[4] as Readable
  const waiting = new Map<number, (answer: Answer) => void>()
  let id = 0
  let tail = ''

  output.setEncoding('utf8')
  output.on('data', (chunk: string) => {
    const parts = (tail + chunk).split('\0')

    tail = parts.pop() ?? ''

    for (const part of parts) {
      const answer = JSON.parse(part) as Answer

      waiting.get(answer.id ?? -1)?.(answer)
    }
  })

  return <T>(method: string, params: object = {}, sessionId?: string): Promise<T> =>
    new Promise((resolve, reject) => {
      const mine = ++id

      waiting.set(mine, ({ result, error }) => {
        waiting.delete(mine)
        if (error) reject(new Error(`${method}: ${error.message}`))
        else resolve(result as T)
      })
      input.write(
        `${JSON.stringify({ id: mine, method, params, ...(sessionId && { sessionId }) })}\0`,
      )
    })
}

/**
 * Режим разработчика - как у всякого, кто нажал «Load unpacked»: без него Chrome после
 * `chrome.runtime.reload()` отключает расширение из папки. Через файл настроек он не включается.
 */
const developerMode = async (send: ReturnType<typeof pipeOf>): Promise<void> => {
  const { targetId } = await send<{ targetId: string }>('Target.createTarget', {
    url: 'chrome://extensions',
  })
  const { sessionId } = await send<{ sessionId: string }>('Target.attachToTarget', {
    targetId,
    flatten: true,
  })

  await until('режим разработчика', async () => {
    const { result } = await send<{ result: { value?: boolean } }>(
      'Runtime.evaluate',
      {
        expression: `(async () => {
          const api = globalThis.chrome?.developerPrivate
          if (!api) return false
          await api.updateProfileConfiguration({ inDeveloperMode: true })
          return (await api.getProfileConfiguration()).inDeveloperMode
        })()`,
        awaitPromise: true,
        returnByValue: true,
      },
      sessionId,
    )

    return result.value === true
  })
  await send('Target.closeTarget', { targetId })
}

describe.skipIf(!ready)('IDE обновилась при открытом Chrome', () => {
  const server = createServer((_, response) => {
    response.writeHead(200, { 'Content-Type': 'text/html' })
    response.end('<!doctype html><title>Page</title><h1>Hello</h1>')
  })
  let dir = ''
  let socketDir = ''
  let hostJs = ''
  let browser: ChildProcess | null = null
  const runtimes: BrowserRuntime[] = []

  /** Запуск IDE со своей сборкой расширения. */
  const ideWith = (extensionDir: string): BrowserRuntime => {
    const runtime = new BrowserRuntime({
      places: {
        channel: 'installed',
        socketPath: join(socketDir, 'installed.sock'),
        hostDir: join(dir, 'native-host'),
        extensionDir: join(dir, 'chrome-extension'),
        legacyExtensionDir: null,
        restartsFile: join(dir, 'restarts.json'),
      },
      source: () => ({ hostJs, extensionDir }),
      execPath: process.execPath,
      ideVersion: 'e2e',
      manifestDirs: () => [join(dir, 'profile/NativeMessagingHosts')],
      changed: () => undefined,
    })

    runtimes.push(runtime)

    return runtime
  }

  const buildOf = (ide: BrowserRuntime) => ide.hub.profiles()[0]?.build

  beforeAll(async () => {
    dir = await realpath(await mkdtemp(join(tmpdir(), 'aw-update-')))
    socketDir = await mkdtemp('/tmp/aw-')
    hostJs = await buildNativeHost(ROOT, join(dir, 'host-build'))
    await makeOld(join(dir, 'old-dist'))
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  }, 60_000)

  afterAll(async () => {
    for (const runtime of runtimes) await runtime.stop()

    if (browser && browser.exitCode === null) {
      const exited = new Promise((resolve) => browser?.once('exit', resolve))

      browser.kill('SIGKILL')
      await exited
    }

    await new Promise((resolve) => server.close(resolve))
    await rm(dir, { recursive: true, force: true, maxRetries: 5 })
    await rm(socketDir, { recursive: true, force: true })
  })

  it('расширение перезагружается само, и живая картинка идёт', async () => {
    const before = ideWith(join(dir, 'old-dist'))

    await before.enable()
    browser = spawn(
      chromium ?? '',
      [
        '--headless=new',
        '--remote-debugging-pipe',
        '--enable-unsafe-extension-debugging',
        `--user-data-dir=${join(dir, 'profile')}`,
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-component-update',
        'about:blank',
      ],
      { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] },
    )

    const send = pipeOf(browser)

    await developerMode(send)
    await send('Extensions.loadUnpacked', { path: join(dir, 'chrome-extension') })
    await until('прежнее расширение', () => buildOf(before) === OLD_BUILD)

    // Человек обновил IDE; Chrome и host прошлого запуска живы и ждут сокет.
    await before.stop()

    const after = ideWith(DIST)
    const fresh = await extensionBuildIn(DIST)

    await after.enable()
    await until('новое расширение', () => buildOf(after) === fresh)

    const live = new BrowserLive()
    const agent = new BrowserAgent(after.hub, { live })
    const pictures: LivePicture[] = []

    await agent.open(
      { ...callOf('p-update', 'update'), projectPath: '/work/project' },
      `http://127.0.0.1:${(server.address() as AddressInfo).port}/`,
    )

    const close = live.open('update', { width: 800, gapMs: () => 100 }, (picture) =>
      pictures.push(picture),
    )

    await until('кадр', () => pictures.length > 0, 5000)
    expect(pictures[0]?.jpeg?.length).toBeGreaterThan(0)
    close()
    await agent.dispose()
  }, 90_000)
})
