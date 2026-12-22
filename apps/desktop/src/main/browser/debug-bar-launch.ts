import { spawn, execFile } from 'node:child_process'
import type { SpawnOptions } from 'node:child_process'
import { tmpdir } from 'node:os'
import { promisify } from 'node:util'

import { IS_MAC } from '../platform'
import { SHOWS_WINDOW } from '../windows/console-hide'
import { startLastingPowerShell } from '../windows/lasting-powershell'
import { psQuote } from '../windows/powershell'
import { macAppOf, relaunchArgs } from './debug-bar'
import type { BrowserProcess } from './debug-bar'
import { quoteWindowsArg } from './win-command-line'

const run = promisify(execFile)

/** Строка для sh в одинарных кавычках: внутри ничего не раскрывается. */
const shellQuote = (value: string): string => `'${value.replaceAll("'", `'\\''`)}'`

/**
 * Попросить браузер выйти, как из его меню: на маке SIGINT главному процессу - Chrome отвечает
 * на него обычным выходом (chrome::AttemptExit в chrome_browser_main_posix.cc), с вопросом
 * «Покинуть сайт?» и сохранением окон. Один раз за жизнь процесса: второй сигнал Chrome уже не
 * ловит, и тот убил бы его на месте, - это помнит debug-bar-asks.ts. SIGTERM не годится: на него
 * Chrome сохраняется как при выключении мака и вопросов страниц не задаёт. На Windows такого
 * сигнала нет, а закрытие окон по одному оставило бы для восстановления только последнее - там
 * выходит человек, false.
 */
export const askBrowserToQuit = (pid: number): boolean => {
  if (!IS_MAC) return false

  try {
    process.kill(pid, 'SIGINT')

    return true
  } catch {
    return false
  }
}

/** Процесс жив: сигнал 0 ничего не делает, только проверяет. Чужой (EPERM) - тоже жив. */
export const isProcessAlive = (pid: number): boolean => {
  try {
    process.kill(pid, 0)

    return true
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM'
  }
}

/**
 * Запустить браузер заново - тем же приложением, с прежними ключами, ключом без плашки и
 * восстановлением окон. На маке - через `open -n`: LaunchServices даёт браузеру чистое
 * окружение и права в системе его, а не IDE (камера, микрофон), и запускает новый экземпляр, даже
 * если macOS ещё помнит прежний. На Windows - сам exe. Не запустился - false.
 */
export const launchBrowser = (browser: BrowserProcess): Promise<boolean> => {
  const args = relaunchArgs(browser.args)
  const app = IS_MAC ? macAppOf(browser.exe) : null

  if (app) {
    return run('open', ['-na', app, '--args', ...args]).then(
      () => true,
      () => false,
    )
  }

  return new Promise((resolve) => {
    const options = { detached: true, stdio: 'ignore', [SHOWS_WINDOW]: true } as SpawnOptions
    const child = spawn(browser.exe, args, options)

    child.once('error', () => resolve(false))
    child.once('spawn', () => {
      child.unref()
      resolve(true)
    })
  })
}

/** Помощник мака: ждёт выхода браузера до срока и запускает его так же, как launchBrowser. */
const macWaiter = (browser: BrowserProcess, seconds: number): string => {
  const args = relaunchArgs(browser.args).map(shellQuote).join(' ')
  const app = macAppOf(browser.exe)
  const start = app
    ? `exec open -na ${shellQuote(app)} --args ${args}`
    : `exec ${shellQuote(browser.exe)} ${args}`

  return [
    `deadline=$(( $(date +%s) + ${seconds} ))`,
    `while kill -0 ${browser.pid} 2>/dev/null; do`,
    '  [ "$(date +%s)" -ge "$deadline" ] && exit 0',
    '  sleep 0.5',
    'done',
    start,
  ].join('\n')
}

/**
 * Помощник Windows: то же через PowerShell. Аргументы - одной строкой по правилам командной
 * строки Windows: Start-Process в Windows PowerShell не берёт в кавычки элементы списка с пробелом.
 */
const windowsWaiter = (browser: BrowserProcess, seconds: number): string => {
  const args = relaunchArgs(browser.args).map(quoteWindowsArg).join(' ')

  return [
    `$deadline = (Get-Date).AddSeconds(${seconds})`,
    `while (Get-Process -Id ${browser.pid} -ErrorAction SilentlyContinue) {`,
    '  if ((Get-Date) -gt $deadline) { exit }',
    '  Start-Sleep -Milliseconds 500',
    '}',
    `Start-Process -FilePath ${psQuote(browser.exe)} -ArgumentList ${psQuote(args)}`,
  ].join('\n')
}

/** Сколько ждать помощника на Windows: IDE в это время уже выходит. */
const WAITER_READY_MS = 15_000

/**
 * IDE выходит посреди перезапуска: браузер уже попросили выйти (или человек выходит сам), и
 * запустить его снова некому. Ждать выхода остаётся отдельный процесс без IDE - тот же срок, тот
 * же запуск. Ответ - номер этого процесса (он теперь ждёт за IDE); не запустился - null.
 */
export const handOffRelaunch = async (
  browser: BrowserProcess,
  untilMs: number,
): Promise<number | null> => {
  const seconds = Math.max(1, Math.ceil(untilMs / 1000))

  if (!IS_MAC) {
    return startLastingPowerShell({
      name: 'agentic-workstation-browser',
      script: windowsWaiter(browser, seconds),
      dir: tmpdir(),
      readyMs: WAITER_READY_MS,
    }).catch((error: unknown) => {
      console.warn('[browser] помощник перезапуска не запустился', error)

      return null
    })
  }

  const child = spawn('/bin/sh', ['-c', macWaiter(browser, seconds)], {
    detached: true,
    stdio: 'ignore',
  })

  child.once('error', (error) =>
    console.warn('[browser] помощник перезапуска не запустился', error),
  )
  child.unref()

  return child.pid ?? null
}

/** Для проверки текстов помощников без запуска. */
export const waiterScripts = { mac: macWaiter, windows: windowsWaiter }
