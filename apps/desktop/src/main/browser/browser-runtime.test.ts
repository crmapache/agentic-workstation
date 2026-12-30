import { rm, stat, mkdir, mkdtemp, symlink, writeFile } from 'node:fs/promises'
import { connect } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, vi, expect, describe, afterEach, beforeEach } from 'vitest'

import { parseLine, encodeLine, LineSplitter } from '@agentic-workstation/browser-protocol/lines'
import type { WelcomeMessage } from '@agentic-workstation/browser-protocol/protocol'

import { ensurePrivateDir } from './browser-hub'
import type { BrowserPlaces } from './browser-places'
import { BrowserRuntime } from './browser-runtime'

/**
 * Расширение, которое ждёт IDE: host живёт с прошлого её запуска и стучится в сокет, пока тот не
 * откроется. Ответ - первое же welcome.
 */
const firstWelcome = (socketPath: string): Promise<WelcomeMessage> =>
  new Promise((resolve) => {
    const dial = () => {
      const socket = connect(socketPath)
      const lines = new LineSplitter()

      socket.setEncoding('utf8')
      socket.on('connect', () => {
        socket.write(
          encodeLine({
            type: 'hello',
            profileKey: 'test1234',
            profileName: 'Work',
            browser: 'Chrome',
            version: '0.1.0',
            build: 'b0',
            launch: 'run1',
          }),
        )
      })
      socket.on('data', (chunk: string) => {
        for (const line of lines.push(chunk)) {
          const message = parseLine(line) as WelcomeMessage

          if (message.type !== 'welcome') continue

          socket.destroy()
          resolve(message)
        }
      })
      socket.on('error', () => setTimeout(dial, 1))
    }

    dial()
  })

describe('мост браузера: установка и уборка', () => {
  let dir = ''
  let socketDir = ''

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'aw-runtime-'))
    // Путь сокета короткий: у macOS предел 104 байта, а tmpdir() длинный.
    socketDir = await mkdtemp('/tmp/aw-rt-')
  })

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true })
    await rm(socketDir, { recursive: true, force: true })
  })

  const places = (socketPath: string | null): BrowserPlaces => ({
    channel: 'dev',
    socketPath,
    hostDir: join(dir, 'native-host/dev'),
    extensionDir: join(dir, 'chrome-extension'),
    legacyExtensionDir: null,
    restartsFile: join(dir, 'restarts.json'),
  })

  const source = async () => {
    const extensionDir = join(dir, 'dist')

    await mkdir(extensionDir, { recursive: true })
    await writeFile(join(extensionDir, 'build.json'), JSON.stringify({ build: 'b1' }))
    await writeFile(join(extensionDir, 'manifest.json'), '{}')
    await writeFile(join(dir, 'host.js'), '')

    return { hostJs: join(dir, 'host.js'), extensionDir }
  }

  it('путь сокета не уложился - код сбоя в состоянии, без исключения', async () => {
    const changed = vi.fn()
    const runtime = new BrowserRuntime({
      places: places(null),
      source: () => null,
      execPath: '/bin/ide',
      ideVersion: '0',
      manifestDirs: () => [join(dir, 'hosts')],
      changed,
    })

    await expect(runtime.enable()).resolves.toBeUndefined()
    expect(runtime.state()).toMatchObject({ installed: false, failure: 'socket-path' })
    expect(changed).toHaveBeenCalled()
  })

  // Повод (2026-12-30): сокет открывался раньше, чем новая сборка ложилась в папку. Расширение успевало
  // подключиться в этот промежуток, слышало «сборка неизвестна» и оставалось старым до перезапуска Chrome.
  it('расширение подключилось в первый же миг - welcome уже называет новую сборку', async () => {
    const socketPath = join(socketDir, 'dev.sock')
    const bridge = await source()
    const runtime = new BrowserRuntime({
      places: places(socketPath),
      source: () => bridge,
      execPath: '/bin/ide',
      ideVersion: '0',
      manifestDirs: () => [join(dir, 'hosts')],
      changed: () => undefined,
    })
    const welcome = firstWelcome(socketPath)

    await runtime.enable()

    expect((await welcome).extensionBuild).toBe('b1')
    await runtime.remove()
  })

  it('уборка снимает сокет, манифест, копию host и файл сокета; повтор ничего не ломает', async () => {
    const socketPath = join(socketDir, 'dev.sock')
    const hosts = join(dir, 'hosts')
    const bridge = await source()
    const runtime = new BrowserRuntime({
      places: places(socketPath),
      source: () => bridge,
      execPath: '/bin/ide',
      ideVersion: '0',
      manifestDirs: () => [hosts],
      changed: () => undefined,
    })

    await runtime.enable()
    expect(runtime.state()).toMatchObject({ installed: true, failure: null })
    expect(runtime.hub.isRunning).toBe(true)
    await stat(join(hosts, 'com.agentic_workstation.browser_dev.json'))

    await runtime.remove()
    await runtime.remove()

    expect(runtime.hub.isRunning).toBe(false)
    expect(runtime.state()).toMatchObject({ installed: false, extensionDir: null })
    await expect(stat(join(hosts, 'com.agentic_workstation.browser_dev.json'))).rejects.toThrow()
    await expect(stat(join(dir, 'native-host/dev'))).rejects.toThrow()
    await expect(stat(socketPath)).rejects.toThrow()
    // Папку расширения человек загрузил в Chrome - она остаётся.
    await stat(join(dir, 'chrome-extension/manifest.json'))
  })

  it('уборка на старте без коннектора: остатки прошлых запусков уходят, моста не было', async () => {
    const hosts = join(dir, 'hosts')
    const changed = vi.fn()

    await mkdir(hosts, { recursive: true })
    await mkdir(join(dir, 'native-host/dev'), { recursive: true })
    await writeFile(join(hosts, 'com.agentic_workstation.browser_dev.json'), '{}')
    await writeFile(join(hosts, 'com.other.host.json'), '{}')

    await new BrowserRuntime({
      places: places(join(socketDir, 'dev.sock')),
      source: () => null,
      execPath: '/bin/ide',
      ideVersion: '0',
      manifestDirs: () => [hosts],
      changed,
    }).remove()

    await expect(stat(join(hosts, 'com.agentic_workstation.browser_dev.json'))).rejects.toThrow()
    await stat(join(hosts, 'com.other.host.json'))
    await expect(stat(join(dir, 'native-host/dev'))).rejects.toThrow()
    expect(changed).not.toHaveBeenCalled()
  })
})

describe('папка сокета', () => {
  let dir = ''

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'aw-private-'))
  })

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  it('своя - права 700, даже если была открыта шире', async () => {
    const own = join(dir, 'own')

    await mkdir(own, { mode: 0o755 })
    await ensurePrivateDir(own)
    expect((await stat(own)).mode & 0o777).toBe(0o700)
  })

  it('ссылка вместо папки - отказ: сокет не слушает в чужом месте', async () => {
    const target = join(dir, 'target')
    const link = join(dir, 'link')

    await mkdir(target)
    await symlink(target, link)
    await expect(ensurePrivateDir(link)).rejects.toThrow('not a private folder')
  })
})
