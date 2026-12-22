import { it, vi, expect, describe, beforeEach } from 'vitest'

import type { CliProcess } from '../cli/cli-process'
import { probeUsage } from './usage-probe'
import { UsageService } from './usage-service'

vi.mock('./usage-probe', () => ({ probeUsage: vi.fn() }))

const windows = (percent: number) => ({
  rate_limits: {
    limits: [{ group: 'session', percent, resets_at: '2026-10-18T01:20:00Z', severity: 'normal' }],
  },
})

/** Процесс разговора, который отвечает на get_usage. */
const liveProcess = (percent: number) =>
  ({ control: vi.fn(() => Promise.resolve(windows(percent))) }) as unknown as CliProcess

const makeService = (live: CliProcess | null = null) =>
  new UsageService({
    cli: () =>
      Promise.resolve({
        binary: 'claude',
        env: {},
        features: {
          manualMode: true,
          allowSkipPermissions: true,
          safeMode: true,
          autoCompactWindow: true,
        },
      }),
    drawerOf: (id) => (id === '' ? null : id === '0123456789abcdef' ? '/d/s-1' : undefined),
    liveProcess: () => live,
    dir: '/data/claude-accounts',
    onChange: () => undefined,
  })

const percentOf = (service: UsageService, id: string) =>
  service.view[id]?.windows[0]?.percent ?? null

beforeEach(() => vi.mocked(probeUsage).mockReset())

describe('лимиты аккаунтов', () => {
  it('без живого разговора - свой процесс, и не чаще своего шага', async () => {
    vi.mocked(probeUsage).mockResolvedValue({
      parsed: {
        windows: [{ group: 'session', model: '', percent: 40, resetsAt: null }],
        extra: null,
        fromServer: true,
      },
      fetchedAt: Date.now(),
    })

    const service = makeService()

    await service.refresh(['0123456789abcdef'])
    await service.refresh(['0123456789abcdef'])

    expect(probeUsage).toHaveBeenCalledTimes(1)
    expect(vi.mocked(probeUsage).mock.calls[0]?.[1]).toBe('/d/s-1')
    expect(percentOf(service, '0123456789abcdef')).toBe(40)
  })

  it('процесс, который сделал ход, отвечает сам - свой процесс не нужен', async () => {
    const live = liveProcess(75)
    const service = makeService(live)

    service.fromProcess('', live)
    await vi.waitFor(() => expect(percentOf(service, '')).toBe(75))
    await service.refresh([''])

    expect(probeUsage).not.toHaveBeenCalled()
  })

  it('отставший ответ не перекрывает более свежий', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })

    const live = { current: liveProcess(80) as CliProcess | null }
    const service = new UsageService({
      cli: () =>
        Promise.resolve({
          binary: 'claude',
          env: {},
          features: {
            manualMode: true,
            allowSkipPermissions: true,
            safeMode: true,
            autoCompactWindow: true,
          },
        }),
      drawerOf: () => null,
      liveProcess: () => live.current,
      dir: '/data/claude-accounts',
      onChange: () => undefined,
    })

    service.fromProcess('', live.current as CliProcess)
    await vi.waitFor(() => expect(percentOf(service, '')).toBe(80))

    // Разговор уснул; свой процесс отвечает из кэша получасовой давности.
    live.current = null
    vi.setSystemTime(Date.now() + 3 * 60 * 1000)
    vi.mocked(probeUsage).mockResolvedValue({
      parsed: {
        windows: [{ group: 'session', model: '', percent: 10, resetsAt: null }],
        extra: null,
        fromServer: false,
      },
      fetchedAt: Date.now() - 30 * 60 * 1000,
    })
    await service.refresh([''])

    expect(probeUsage).toHaveBeenCalledTimes(1)
    expect(percentOf(service, '')).toBe(80)
    vi.useRealTimers()
  })

  it('подставленные цифры живого процесса - на момент его хода и не перекрывают ответ сервера', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })

    const fromServer = {
      rate_limits: {
        limits: [{ group: 'weekly', percent: 100, resets_at: '2026-12-03T11:00:00Z' }],
      },
    }
    // Сервер отбил вопрос (429): CLI отвечает заголовками последнего хода, без списка limits.
    const fromHeaders = {
      rate_limits: { seven_day: { utilization: 93, resets_at: '2026-12-03T11:00:00Z' } },
    }
    const control = vi.fn(() => Promise.resolve<object>(fromServer))
    const live = { control } as unknown as CliProcess
    const service = makeService(live)
    const heard = Date.now()

    service.fromProcess('', live)
    await vi.waitFor(() => expect(percentOf(service, '')).toBe(100))

    // Через полминуты сервер отбивает частый вопрос, и процесс отвечает тем, что слышал в ходе.
    control.mockResolvedValue(fromHeaders)
    vi.setSystemTime(heard + 30_000)
    await service.refresh([''])

    expect(control).toHaveBeenCalledTimes(2)
    expect(percentOf(service, '')).toBe(100)

    // Нового ответа сервера нет - подставленные цифры встают, но с датой хода, а не вопроса.
    const fresh = makeService(live)

    fresh.fromProcess('', live)
    await vi.waitFor(() => expect(percentOf(fresh, '')).toBe(93))

    expect(fresh.view['']?.fetchedAt).toBe(heard + 30_000)
    vi.useRealTimers()
  })

  it('отказ лимита по неделе - неделя полная до сброса, «можно» снимает', () => {
    const changes = { count: 0 }
    const service = new UsageService({
      cli: () => Promise.resolve(null),
      drawerOf: () => null,
      liveProcess: () => liveProcess(93),
      dir: '/data/claude-accounts',
      onChange: () => {
        changes.count += 1
      },
    })
    const resetsAt = Math.round(Date.now() / 1000) + 3600
    const refusal = (status: string) => ({
      type: 'rate_limit_event',
      rate_limit_info: {
        status,
        resetsAt,
        rateLimitType: 'seven_day',
        unifiedWindows: { seven_day: { utilization: 0.93, resetsAt, status } },
      },
    })

    service.noteLimitEvent('', refusal('rejected'))
    service.noteLimitEvent('', refusal('rejected'))

    expect(service.view['']?.windows).toEqual([
      { group: 'weekly', model: '', percent: 100, resetsAt: resetsAt * 1000 },
    ])
    expect(changes.count).toBe(1)

    service.noteLimitEvent('', refusal('allowed'))

    expect(service.view['']).toBeUndefined()
    expect(changes.count).toBe(2)
  })

  it('чужой id - ничего не спрашивается', async () => {
    await makeService().refresh(['ffffffffffffffff'])

    expect(probeUsage).not.toHaveBeenCalled()
  })
})
