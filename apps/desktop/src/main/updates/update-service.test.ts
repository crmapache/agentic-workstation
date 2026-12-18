import { it, vi, expect, describe, beforeEach } from 'vitest'

import type { UpdateStatus } from '@shared/updates'

import type { UpdateManifest } from './update-manifest'
import { UpdateService } from './update-service'
import { UPDATE_ASSET_KEY } from './update.constants'

const fetchManifest = vi.hoisted(() => vi.fn())

vi.mock('electron', () => ({ powerMonitor: { on: vi.fn() } }))
vi.mock('./update-download', () => ({ fetchUpdateManifest: fetchManifest, downloadAsset: vi.fn() }))
vi.mock('./app-bundle', () => ({
  findAppBundle: () => '/Applications/Agentic Workstation.app',
  getManualUpdateReason: () => Promise.resolve(null),
  // Подпись установленного не прочиталась - установка падает до загрузки, статус «сбой».
  readDesignatedRequirement: () => Promise.resolve(null),
}))
vi.mock('./update-installer', () => ({ removeBundleDir: () => Promise.resolve() }))

const manifest = (version: string): UpdateManifest => ({
  version,
  notes: '',
  releasedAt: '',
  assets: { [UPDATE_ASSET_KEY]: { url: 'https://example.com/app.zip', sha512: 'x', size: 1 } },
})

const serviceOf = () => {
  const statuses: UpdateStatus[] = []
  const service = new UpdateService({
    feedUrl: 'https://example.com/latest.json',
    currentVersion: '0.1.70',
    isPackaged: true,
    executablePath: '/Applications/Agentic Workstation.app/Contents/MacOS/Agentic Workstation',
    downloadsDir: '/nonexistent-agentic-workstation-test',
    logPath: '/nonexistent-agentic-workstation-test/update.log',
    relaunchEnv: [],
    relaunchInBackground: false,
    browserHostName: 'test',
    onStatus: (status) => statuses.push(status),
    quit: vi.fn(),
  })

  return { service, statuses }
}

describe('проверка обновления', () => {
  beforeEach(() => {
    fetchManifest.mockReset()
  })

  it('новая версия - уведомление один раз; повторная проверка его не рассылает заново', async () => {
    fetchManifest.mockResolvedValue(manifest('0.1.71'))
    const { service, statuses } = serviceOf()

    expect(await service.check()).toEqual({ kind: 'offered', version: '0.1.71' })
    expect(await service.check()).toEqual({ kind: 'offered', version: '0.1.71' })
    expect(statuses.map((status) => status.kind)).toEqual(['available'])
  })

  it('та же или старая версия - новее нет, окно не трогается', async () => {
    fetchManifest.mockResolvedValue(manifest('0.1.70'))
    const { service, statuses } = serviceOf()

    expect(await service.check()).toEqual({ kind: 'current', latest: '0.1.70' })
    expect(statuses).toEqual([])
  })

  it('у новой нет сборки этой платформы - для неё новее нет', async () => {
    fetchManifest.mockResolvedValue({ ...manifest('0.1.71'), assets: {} })
    const { service } = serviceOf()

    expect(await service.check()).toEqual({ kind: 'current', latest: '0.1.71' })
  })

  it('закрытое уведомление не возвращается в угол, а версия остаётся и ставится', async () => {
    fetchManifest.mockResolvedValue(manifest('0.1.71'))
    const { service, statuses } = serviceOf()

    await service.check()

    expect(service.dismiss()).toMatchObject({
      kind: 'available',
      version: '0.1.71',
      dismissed: true,
    })
    expect(await service.check()).toEqual({ kind: 'dismissed', version: '0.1.71' })
    // Повторное закрытие и проверка по таймеру ничего заново не рассылают.
    service.dismiss()
    expect(statuses.map((status) => status.kind)).toEqual(['available', 'available'])

    // Кнопка в Settings → Updates ставит закрытую версию так же, как кнопка уведомления.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)

    await service.install()
    expect(statuses.map((status) => status.kind)).toContain('downloading')
    warn.mockRestore()
  })

  it('версия новее закрытой встаёт новым уведомлением', async () => {
    fetchManifest.mockResolvedValue(manifest('0.1.71'))
    const { service } = serviceOf()

    await service.check()
    service.dismiss()
    fetchManifest.mockResolvedValue(manifest('0.1.72'))

    expect(await service.check()).toEqual({ kind: 'offered', version: '0.1.72' })
    expect(service.getStatus()).toMatchObject({
      kind: 'available',
      version: '0.1.72',
      dismissed: false,
    })
  })

  it('закрытый сбой установки остаётся сбоем с причиной', async () => {
    fetchManifest.mockResolvedValue(manifest('0.1.71'))
    const { service } = serviceOf()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)

    await service.check()
    await service.install()
    service.dismiss()

    expect(service.getStatus()).toEqual({
      kind: 'failed',
      version: '0.1.71',
      reason: 'signature',
      dismissed: true,
    })
    expect(await service.check()).toEqual({ kind: 'dismissed', version: '0.1.71' })
    warn.mockRestore()
  })

  it('проверки, совпавшие по времени, ждут одну и ту же', async () => {
    let answer: (value: UpdateManifest) => void = () => undefined

    fetchManifest.mockReturnValue(new Promise((resolve) => (answer = resolve)))
    const { service } = serviceOf()
    const first = service.check()
    const second = service.check()

    answer(manifest('0.1.71'))

    expect(await first).toEqual(await second)
    expect(fetchManifest).toHaveBeenCalledTimes(1)

    await service.check()

    expect(fetchManifest).toHaveBeenCalledTimes(2)
  })

  it('человек нажал «Установить», пока шла проверка, - загрузку уведомление не перебивает', async () => {
    let answer: (value: UpdateManifest) => void = () => undefined

    fetchManifest.mockResolvedValueOnce(manifest('0.1.71'))
    const { service } = serviceOf()

    await service.check()
    fetchManifest.mockReturnValue(new Promise((resolve) => (answer = resolve)))
    const checking = service.check()
    // Загрузка встала на статус «качается» и ждёт подписи - ровно посреди проверки.
    const installing = service.install()

    expect(service.getStatus()).toMatchObject({ kind: 'downloading' })
    answer(manifest('0.1.72'))

    expect(await checking).toEqual({ kind: 'busy', version: '0.1.71' })
    await installing
  })

  it('манифест не прочитался - итог со словами ошибки, не исключение', async () => {
    fetchManifest.mockRejectedValue(new Error('offline'))
    const { service, statuses } = serviceOf()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)

    expect(await service.check()).toEqual({ kind: 'unreachable', error: 'offline' })
    expect(statuses).toEqual([])
    warn.mockRestore()
  })

  it('сбой установки той же версии проверка не стирает', async () => {
    fetchManifest.mockResolvedValue(manifest('0.1.71'))
    const { service } = serviceOf()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)

    await service.check()
    await service.install()

    expect(service.getStatus()).toMatchObject({ kind: 'failed', reason: 'signature' })
    expect(await service.check()).toEqual({ kind: 'offered', version: '0.1.71' })
    expect(service.getStatus()).toMatchObject({ kind: 'failed', reason: 'signature' })
    warn.mockRestore()
  })
})
