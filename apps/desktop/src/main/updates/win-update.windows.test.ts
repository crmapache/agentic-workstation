import { spawn, execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, copyFile, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'

import { it, expect, describe } from 'vitest'

import { IS_WINDOWS } from '../platform'
import { psQuote, windowsPowerShell } from '../windows/powershell'
import { leave, buildLeavingParent } from '../windows/__fixtures__/leaving-parent.build'
import { INSTALLER_WAIT_MS } from './update.constants'
import { browserHostKeys } from './win-install-watch'

/**
 * Обновление целиком на настоящей Windows: стоит старая выпущенная версия и запущена, сторож ждёт
 * её выхода, ставит новую выпущенную и открывает её. Ставит IDE на машину по-настоящему, поэтому
 * только на чистой машине проверки (.github/workflows/windows.yml), которая и даёт установщики.
 */
const OLD_INSTALLER = process.env['AGENTIC_WORKSTATION_WINDOWS_OLD_INSTALLER']
const NEW_INSTALLER = process.env['AGENTIC_WORKSTATION_WINDOWS_NEW_INSTALLER']
const run = promisify(execFile)
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

const ask = async (script: string): Promise<string> =>
  (
    await run(windowsPowerShell(), ['-NoProfile', '-NonInteractive', '-Command', script])
  ).stdout.trim()

const versionOf = (exe: string) =>
  ask(`(Get-Item -LiteralPath ${psQuote(exe)}).VersionInfo.ProductVersion`)

/** Номера процессов, запущенных из этого exe. */
const running = async (exe: string): Promise<number[]> =>
  (
    await ask(
      `Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -eq ${psQuote(exe)} } | ForEach-Object { $_.ProcessId }`,
    )
  )
    .split(/\s+/)
    .filter(Boolean)
    .map(Number)

describe.runIf(IS_WINDOWS && OLD_INSTALLER && NEW_INSTALLER)(
  'обновление IDE на Windows целиком',
  () => {
    it('старая версия закрылась - встала новая и открылась сама', async () => {
      const dir = await mkdtemp(join(tmpdir(), 'aw update '))
      const exe = join(
        process.env['LOCALAPPDATA'] ?? '',
        'Programs',
        'agentic-workstation',
        'Agentic Workstation.exe',
      )
      const installer = join(dir, 'setup.exe')
      const logPath = join(dir, 'logs', 'update.log')

      await copyFile(NEW_INSTALLER ?? '', installer)
      await run(OLD_INSTALLER ?? '', ['/S'])
      await expect.poll(() => existsSync(exe), { timeout: 60_000 }).toBe(true)

      const before = await versionOf(exe)
      const ide = spawn(exe, [], { detached: true, stdio: 'ignore' })

      await pause(8_000)
      expect(ide.exitCode).toBeNull()

      await leave(await buildLeavingParent(dir), dir, {
        update: {
          version: 'new',
          installerPath: installer,
          appExe: exe,
          pid: ide.pid ?? 0,
          waitMs: INSTALLER_WAIT_MS,
          logPath,
          workDir: dir,
          hostKeys: browserHostKeys('com.agentic_workstation.browser'),
        },
      })

      // Пока старая IDE открыта, сторож ничего не ставит.
      await pause(3_000)
      expect(await versionOf(exe)).toBe(before)
      ide.kill()

      try {
        await expect
          .poll(() => readFile(logPath, 'utf8').catch(() => ''), {
            timeout: 180_000,
            interval: 2_000,
          })
          .toContain('installed, the installer opened the new version')
        expect(await versionOf(exe)).not.toBe(before)
        await expect
          .poll(async () => (await running(exe)).length, { timeout: 60_000, interval: 2_000 })
          .toBeGreaterThan(0)
      } finally {
        console.log(await readFile(logPath, 'utf8').catch(() => 'журнала нет'))
      }

      console.log(`было ${before}, стало ${await versionOf(exe)}`)
    }, 360_000)
  },
)
