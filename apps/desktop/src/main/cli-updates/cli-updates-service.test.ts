import { it, vi, expect, describe } from 'vitest'

import type { CliUpdates } from '@shared/cli-updates'

import type { CliSource, CliSubject } from './cli-subjects'
import { CliUpdatesService } from './cli-updates-service'
import type { UpdaterEnd } from './updater-run'

/** CLI на машине - подставной: версия живёт в переменной, установщик её меняет. */
const machine = () => {
  const state = { installed: '0.179.0', latest: '0.181.0', present: true }
  const source: CliSource = {
    latest: () => Promise.resolve(state.latest || null),
    updater: { via: 'cli', args: ['update'] },
    command: 'codex update',
  }
  const subject: CliSubject = {
    provider: 'codex',
    locate: () => Promise.resolve(state.present ? { binary: '/no/such/codex', env: {} } : null),
    sourceFor: () => source,
  }

  return { state, subject }
}

const serviceOf = (
  subject: CliSubject,
  installer: (onLine: (line: string) => void) => Promise<UpdaterEnd>,
  installed: () => string,
) => {
  const changes: CliUpdates[] = []
  const service = new CliUpdatesService([subject], {
    fetchText: () => Promise.resolve(null),
    onChange: (updates) => changes.push(updates),
    run: (_target, onLine) => installer(onLine),
    versionOf: () => Promise.resolve(installed()),
  })

  return { service, changes }
}

describe('обновление CLI провайдера (ADR 0251)', () => {
  it('версия новее - «есть»; та же или CLI нет - показывать нечего', async () => {
    const { state, subject } = machine()
    const { service } = serviceOf(
      subject,
      () => Promise.reject(new Error('нет')),
      () => state.installed,
    )

    await service.check()
    expect(service.get().codex).toMatchObject({
      phase: 'available',
      installed: '0.179.0',
      latest: '0.181.0',
      command: 'codex update',
    })

    state.installed = '0.181.0'
    await service.check()
    expect(service.get()).toEqual({})

    state.present = false
    state.installed = '0.179.0'
    await service.check()
    expect(service.get()).toEqual({})
  })

  it('установщик идёт - строки его вывода; версия встала - «готово» до крестика', async () => {
    const { state, subject } = machine()
    let finish: () => void = () => undefined
    const { service } = serviceOf(
      subject,
      (onLine) =>
        new Promise((resolve) => {
          onLine('==> Downloading codex 0.181.0')
          finish = () => {
            state.installed = '0.181.0'
            resolve({ code: 0, last: 'done', timedOut: false })
          }
        }),
      () => state.installed,
    )

    await service.check()
    service.run('codex')
    await vi.waitFor(() =>
      expect(service.get().codex).toMatchObject({
        phase: 'updating',
        line: '==> Downloading codex 0.181.0',
      }),
    )

    // Проверка по расписанию посреди установки её не трогает.
    await service.check()
    expect(service.get().codex?.phase).toBe('updating')

    finish()
    await vi.waitFor(() => expect(service.get().codex?.phase).toBe('done'))
    expect(service.get().codex?.installed).toBe('0.181.0')

    await service.check()
    expect(service.get().codex?.phase).toBe('done')
    expect(service.dismiss('codex')).toEqual({})
  })

  it('установщик кончился, а версия та же - сбой со словами установщика или кодом причины', async () => {
    const { state, subject } = machine()
    const ends: UpdaterEnd[] = [
      { code: 1, last: 'Error: Another active Homebrew update process', timedOut: false },
      { code: 0, last: '', timedOut: false },
      { code: null, last: '', timedOut: false },
      { code: null, last: '45% (64/140 MB)', timedOut: true },
    ]
    const { service } = serviceOf(
      subject,
      () => Promise.resolve(ends.shift() ?? { code: 0, last: '', timedOut: false }),
      () => state.installed,
    )

    await service.check()

    for (const line of [
      'Error: Another active Homebrew update process',
      'code:unchanged',
      'code:spawn',
    ]) {
      service.run('codex')
      await vi.waitFor(() => expect(service.get().codex?.phase).toBe('failed'))
      expect(service.get().codex?.line).toBe(line)
    }

    // Сбой той же версии проверка не сбрасывает в «есть», а «готово» крестик не убирает чужое.
    await service.check()
    expect(service.get().codex?.phase).toBe('failed')
    expect(service.dismiss('codex').codex?.phase).toBe('failed')
  })

  it('CLI пропал до установки - сбой «нет на машине»; запуск без версии - ничего', async () => {
    const { state, subject } = machine()
    const { service } = serviceOf(
      subject,
      () => Promise.resolve({ code: 0, last: '', timedOut: false }),
      () => state.installed,
    )

    expect(service.run('codex')).toEqual({})

    await service.check()
    state.present = false
    service.run('codex')
    await vi.waitFor(() => expect(service.get().codex?.line).toBe('code:missing'))
  })
})
