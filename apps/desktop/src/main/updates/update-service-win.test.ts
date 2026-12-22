import { it, vi, expect, describe, beforeEach } from 'vitest'

import type { UpdateStatus } from '@shared/updates'

import { UpdateError } from './update-error'
import { UpdateService } from './update-service'

const watchInstaller = vi.hoisted(() => vi.fn<() => Promise<number>>())

vi.mock('electron', () => ({ powerMonitor: { on: vi.fn() } }))
vi.mock('../platform', () => ({ IS_MAC: false, IS_WINDOWS: true }))
vi.mock('./app-bundle', () => ({ getManualUpdateReason: () => Promise.resolve(null) }))
vi.mock('./update-installer', () => ({}))
vi.mock('./win-update', () => ({ watchInstaller, verifyInstaller: vi.fn() }))
vi.mock('./update-download', () => ({
  downloadAsset: () => Promise.resolve(),
  fetchUpdateManifest: () =>
    Promise.resolve({
      version: '0.1.71',
      notes: '',
      releasedAt: '',
      assets: { 'win-x64': { url: 'https://example.com/setup.exe', sha512: 'x', size: 1 } },
    }),
}))

const setup = async () => {
  const statuses: UpdateStatus[] = []
  const quit = vi.fn()
  const service = new UpdateService({
    feedUrl: 'https://example.com/latest.json',
    currentVersion: '0.1.70',
    isPackaged: true,
    executablePath: 'C:\\Programs\\agentic-workstation\\Agentic Workstation.exe',
    downloadsDir: '/nonexistent-agentic-workstation-test',
    logPath: '/nonexistent-agentic-workstation-test/update.log',
    relaunchEnv: [],
    relaunchInBackground: false,
    browserHostName: 'test',
    onStatus: (status) => statuses.push(status),
    quit,
  })

  await service.check()

  return { service, statuses, quit }
}

describe('обновление на Windows: IDE выходит, только когда сторож уже работает (ADR 0272)', () => {
  beforeEach(() => {
    watchInstaller.mockReset()
  })

  it('сторож не пошёл - IDE не закрывается, а говорит о сбое; повтор возможен', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const { service, quit } = await setup()

    watchInstaller.mockRejectedValueOnce(new UpdateError('install', 'сторож молчит'))
    await service.install()

    expect(quit).not.toHaveBeenCalled()
    expect(service.getStatus()).toMatchObject({ kind: 'failed', reason: 'install' })

    watchInstaller.mockResolvedValueOnce(4242)
    await service.install()

    expect(quit).toHaveBeenCalledTimes(1)
    warn.mockRestore()
  })

  it('пока сторож поднимается, IDE открыта и говорит «ставится»', async () => {
    let ready: (pid: number) => void = () => undefined
    const { service, quit, statuses } = await setup()

    watchInstaller.mockReturnValue(new Promise((resolve) => (ready = resolve)))

    const installing = service.install()

    await vi.waitFor(() => expect(watchInstaller).toHaveBeenCalled())
    expect(statuses.at(-1)).toEqual({ kind: 'installing', version: '0.1.71' })
    expect(quit).not.toHaveBeenCalled()

    ready(4242)
    await installing
    expect(quit).toHaveBeenCalledTimes(1)
  })
})
