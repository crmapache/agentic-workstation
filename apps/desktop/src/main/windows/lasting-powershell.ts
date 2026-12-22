import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { rm, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import { psQuote, windowsPowerShell } from './powershell'

/** Скрипт PowerShell, который доделывает работу за вышедшую IDE. */
export type LastingScript = {
  /** Начало имени файла скрипта - латиница без пробелов. */
  name: string
  script: string
  /** Рабочая папка процесса, туда же кладётся файл скрипта. */
  dir: string
  /** Сколько ждать, пока скрипт скажет, что пошёл. */
  readyMs: number
}

const POLL_MS = 100

/**
 * Начало файла: скрипт пишет свой номер - по нему IDE знает, что он правда выполняется, - и
 * убирает свой файл: PowerShell уже прочёл его целиком.
 */
export const lastingBody = (readyPath: string, script: string): string =>
  [
    `Set-Content -LiteralPath ${psQuote(readyPath)} -Value $PID -Encoding ASCII`,
    'Remove-Item -LiteralPath $PSCommandPath -Force -ErrorAction SilentlyContinue',
    script,
  ].join('\n')

/**
 * Команда промежуточного PowerShell. Файл - именем от рабочей папки: Start-Process склеивает
 * аргументы пробелом без кавычек, и путь с пробелом в имени человека развалился бы.
 */
export const lastingLauncher = (dir: string, fileName: string): string =>
  [
    `Start-Process -FilePath ${psQuote(windowsPowerShell())}`,
    `-ArgumentList '-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',${psQuote(fileName)}`,
    `-WorkingDirectory ${psQuote(dir)} -WindowStyle Hidden -ErrorAction Stop`,
  ].join(' ')

/**
 * Запустить скрипт PowerShell, который переживёт выход IDE (Windows, ADR 0272). Сбывается номером
 * его процесса, когда скрипт уже выполняется; не пошёл - ошибка.
 *
 * Прямой `spawn('powershell.exe', { detached: true })` не годится: Node ставит DETACHED_PROCESS,
 * процесс остаётся без консоли, и PowerShell выходит, не начав скрипт (nodejs/node#51018), а
 * `spawn` при этом сбывается. Без detached процесс жил бы, но libuv гасит его вместе с IDE. Поэтому
 * запуск в два шага: обычный скрытый PowerShell поднимает через Start-Process второй - со своей
 * консолью и вне задания libuv (потомки из него выходят, SILENT_BREAKAWAY_OK).
 */
export const startLastingPowerShell = async ({
  name,
  script,
  dir,
  readyMs,
}: LastingScript): Promise<number> => {
  const id = `${name}-${randomUUID().slice(0, 8)}`
  const file = join(dir, `${id}.ps1`)
  const ready = join(dir, `${id}.ready`)

  // С BOM: без него Windows PowerShell прочёл бы файл в кодовой странице системы, и путь с
  // кириллицей в имени человека не открылся бы.
  await writeFile(file, `\ufeff${lastingBody(ready, script)}`)

  try {
    return await launched(lastingLauncher(dir, `${id}.ps1`), dir, ready, readyMs)
  } catch (error) {
    // Опоздавший процесс не найдёт своего файла и ничего не сделает за спиной у IDE.
    await rm(file, { force: true }).catch(() => undefined)
    throw error
  } finally {
    await rm(ready, { force: true }).catch(() => undefined)
  }
}

/** Поднять промежуточный PowerShell и дождаться номера процесса скрипта. */
const launched = async (
  command: string,
  dir: string,
  ready: string,
  readyMs: number,
): Promise<number> => {
  let failure: string | null = null
  const launcher = spawn(
    windowsPowerShell(),
    ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', command],
    { stdio: 'ignore', cwd: dir, windowsHide: true },
  )

  launcher.once('error', (error) => {
    failure = `PowerShell did not start: ${error.message}`
  })
  launcher.once('exit', (code) => {
    if (code !== 0) failure = `PowerShell could not start the script (exit code ${code})`
  })

  const deadline = Date.now() + readyMs

  while (Date.now() < deadline) {
    const pid = Number.parseInt(await readFile(ready, 'utf8').catch(() => ''), 10)

    if (pid > 0) return pid
    if (failure) throw new Error(failure)

    await new Promise((resolve) => setTimeout(resolve, POLL_MS))
  }

  launcher.kill()
  throw new Error(`the script did not report in ${Math.round(readyMs / 1000)} s`)
}
