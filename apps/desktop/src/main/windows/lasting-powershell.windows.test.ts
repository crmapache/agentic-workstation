import { spawn } from 'node:child_process'
import { rm, mkdtemp, readdir, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, expect, afterAll, describe, beforeAll } from 'vitest'

import { IS_WINDOWS } from '../platform'
import { startLastingPowerShell } from './lasting-powershell'
import { psQuote, windowsPowerShell } from './powershell'
import { leave, buildLeavingParent } from './__fixtures__/leaving-parent.build'

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const textOf = (path: string) => readFile(path, 'utf8').catch(() => '')

/**
 * На настоящей Windows (.github/workflows/windows.yml): с мака этого не увидеть, и обновление
 * дважды выпускалось сломанным.
 */
describe.runIf(IS_WINDOWS)('PowerShell, который переживает IDE, на Windows (ADR 0272)', () => {
  let dir = ''
  let parent = ''

  beforeAll(async () => {
    // Пробел и кириллица - как в имени человека: путь идёт и в аргументы, и внутрь скрипта.
    dir = await mkdtemp(join(tmpdir(), 'aw Олег '))
    parent = await buildLeavingParent(dir)
  }, 60_000)

  afterAll(() => rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 }))

  it('скрипт доделывает работу после выхода родителя, следов не остаётся', async () => {
    const done = join(dir, 'done.txt')
    const pid = await leave(parent, dir, {
      script: {
        name: 'aw-test',
        script: `Start-Sleep -Seconds 3\nSet-Content -LiteralPath ${psQuote(done)} -Value 'ok' -Encoding ASCII`,
        dir,
        readyMs: 30_000,
      },
    })

    expect(pid).toBeGreaterThan(0)
    // Родитель уже ушёл, а скрипт ещё спит: работа идёт без него.
    expect(await textOf(done)).toBe('')
    await expect.poll(() => textOf(done), { timeout: 20_000 }).toContain('ok')
    expect((await readdir(dir)).filter((name) => /\.(ps1|ready)$/.test(name))).toEqual([])
  }, 90_000)

  it('скрипт не пошёл - ошибка, а не молчаливый успех', async () => {
    await expect(
      startLastingPowerShell({
        name: 'aw-broken',
        script: 'this is ( not a script',
        dir,
        readyMs: 8_000,
      }),
    ).rejects.toThrow(/did not report/)
  }, 30_000)

  // Так IDE запускала сторожа до ADR 0272: spawn сбывается, а скрипт не выполняется. Тест упал -
  // Node или PowerShell это починили (nodejs/node#51018), и запуск можно упростить.
  it('прямой detached-запуск PowerShell скрипт не выполняет', async () => {
    const marker = join(dir, 'detached.txt')
    const child = spawn(
      windowsPowerShell(),
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `Set-Content -LiteralPath ${psQuote(marker)} -Value 'ran'`,
      ],
      { detached: true, stdio: 'ignore', cwd: dir, windowsHide: true },
    )

    await new Promise((resolve, reject) => {
      child.once('spawn', resolve)
      child.once('error', reject)
    })
    await pause(10_000)
    expect(await textOf(marker)).toBe('')
  }, 30_000)
})
