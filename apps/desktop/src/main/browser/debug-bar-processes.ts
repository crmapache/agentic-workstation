import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

import { IS_MAC, IS_WINDOWS } from '../platform'
import { psQuote } from '../windows/powershell'
import { browserName, hostParents, absoluteArgs } from './debug-bar'
import type { BrowserProcess } from './debug-bar'
import { readProcess } from './proc-args'
import { splitWindowsCommandLine } from './win-command-line'

const run = promisify(execFile)

/** Список всех процессов машины у `ps` - сотни строк, с запасом. */
const PS_MAX_BUFFER = 16 * 1024 * 1024

/**
 * Сколько ждать список процессов. `ps` отвечает за доли секунды, WMI на Windows - за секунды,
 * но сломанный WMI может не ответить никогда: тогда чтение кончается сбоем, а не висит.
 */
const PS_TIMEOUT_MS = 10_000
const WMI_TIMEOUT_MS = 30_000

/**
 * Windows: процессы host этой IDE (host.js в командной строке) и их браузер - родитель,
 * а если между ними cmd.exe (Chrome запускает обёртку .cmd через него) - родитель cmd.exe.
 * Сам PowerShell видит путь host.js в своей командной строке - его пропускаем. Время старта -
 * числом FILETIME: строка даты зависела бы от языка Windows.
 */
const windowsScript = (hostJs: string): string => `
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
$ErrorActionPreference = 'SilentlyContinue'
$all = @(Get-CimInstance Win32_Process)
$byId = @{}
foreach ($p in $all) { $byId[[int]$p.ProcessId] = $p }
$needle = ${psQuote(hostJs)}
$seen = @{}
$out = @()
foreach ($p in $all) {
  if ([int]$p.ProcessId -eq $PID) { continue }
  if (-not $p.CommandLine -or -not $p.CommandLine.Contains($needle)) { continue }
  $up = $byId[[int]$p.ParentProcessId]
  while ($up -and $up.Name -ieq 'cmd.exe') { $up = $byId[[int]$up.ParentProcessId] }
  if (-not $up -or $seen.ContainsKey([int]$up.ProcessId)) { continue }
  $seen[[int]$up.ProcessId] = $true
  $description = $null
  if ($up.ExecutablePath) { $description = (Get-Item -LiteralPath $up.ExecutablePath).VersionInfo.FileDescription }
  $started = $null
  if ($up.CreationDate) { $started = [string]$up.CreationDate.ToFileTimeUtc() }
  $out += [pscustomobject]@{ pid = [int]$up.ProcessId; exe = $up.ExecutablePath; commandLine = $up.CommandLine; description = $description; started = $started }
}
ConvertTo-Json -Compress -InputObject @($out)
`

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/**
 * Ответ скрипта Windows - браузерами. Без командной строки или времени старта процесс чужой
 * (другой пользователь, система) - его не перезапустить, пропускаем. Не разобрался - null.
 */
export const parseWindowsBrowsers = (json: string): BrowserProcess[] | null => {
  let value: unknown

  try {
    value = JSON.parse(json.trim() || '[]')
  } catch {
    return null
  }

  const list = Array.isArray(value) ? value : [value]

  return list.flatMap((item) => {
    if (!isRecord(item) || typeof item['pid'] !== 'number') return []

    const { commandLine, started } = item

    if (typeof commandLine !== 'string' || !commandLine.trim() || typeof started !== 'string')
      return []

    const [program = '', ...args] = splitWindowsCommandLine(commandLine)
    const exe = typeof item['exe'] === 'string' && item['exe'] ? item['exe'] : program
    const description = typeof item['description'] === 'string' ? item['description'] : null

    return [{ pid: item['pid'], exe, args, name: browserName(exe, description), started }]
  })
}

/**
 * Мак: процесс браузера - от ядра (proc-args.ts), пути в ключах - от его рабочей папки.
 * Процесс ушёл между `ps` и чтением - его нет и в списке.
 */
const macBrowser = (pid: number): BrowserProcess[] => {
  const read = readProcess(pid)

  if (!read) return []

  const args = read.argv.slice(1)

  return [
    {
      pid,
      exe: read.exe,
      args: read.cwd ? absoluteArgs(args, read.cwd) : args,
      name: browserName(read.exe),
      started: read.started,
    },
  ]
}

const listOnMac = async (hostJs: string): Promise<BrowserProcess[]> => {
  const { stdout } = await run('ps', ['-axww', '-o', 'pid=,ppid=,args='], {
    encoding: 'utf8',
    maxBuffer: PS_MAX_BUFFER,
    timeout: PS_TIMEOUT_MS,
  })

  return hostParents(stdout, hostJs).flatMap(macBrowser)
}

const listOnWindows = async (hostJs: string): Promise<BrowserProcess[] | null> => {
  const { stdout } = await run(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', windowsScript(hostJs)],
    { encoding: 'utf8', windowsHide: true, maxBuffer: PS_MAX_BUFFER, timeout: WMI_TIMEOUT_MS },
  )

  return parseWindowsBrowsers(stdout)
}

/**
 * Браузеры, в которых сейчас работает расширение этой IDE: родители её процессов host. Не
 * прочиталось (сбой, тайм-аут) - null: окно оставляет прежний список, а не прячет браузеры.
 */
export const listBrowserProcesses = async (hostJs: string): Promise<BrowserProcess[] | null> => {
  try {
    if (IS_MAC) return await listOnMac(hostJs)

    if (IS_WINDOWS) return await listOnWindows(hostJs)

    return []
  } catch (error) {
    console.warn('[browser] процессы браузеров не прочитались', error)

    return null
  }
}
