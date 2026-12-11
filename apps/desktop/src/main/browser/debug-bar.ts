import { posix, basename } from 'node:path'

/**
 * Ключ запуска, с которым Chrome не показывает плашку «"…" started debugging this browser»
 * (ADR 0180). Плашку ставит сам Chrome на любой chrome.debugger.attach, во всех окнах и
 * профилях сразу, и снять её расширение не может: только этот ключ или установка расширения
 * политикой (chrome/browser/extensions/api/debugger/debugger_api.cc). Ключ касается всех
 * расширений с отладчиком, не только нашего.
 */
export const QUIET_SWITCH = '--silent-debugger-extension-api'

/** Открыть окна и вкладки прошлого запуска - как сам Chrome после обновления. */
export const RESTORE_SWITCH = '--restore-last-session'

/** Процесс браузера, в котором работает расширение этой IDE: его host - наш ребёнок. */
export type BrowserProcess = {
  pid: number
  /** Исполняемый файл главного процесса. */
  exe: string
  /** Аргументы запуска без нулевого (пути программы). */
  args: string[]
  /** Имя для человека: Google Chrome, Brave Browser, Microsoft Edge. */
  name: string
  /**
   * Время старта процесса: с номером - ключ перезапуска (debug-bar-asks.ts). Номер процесса
   * система отдаёт заново, а время старта у нового процесса другое.
   */
  started: string
}

/** Ключ процесса браузера в общем файле перезапусков. */
export const browserKey = ({ pid, started }: BrowserProcess): string => `${pid}@${started}`

/** Имя ключа без дефисов и значения, в нижнем регистре: Windows принимает ключи любым. */
const switchName = (arg: string): string | null => {
  const match = /^--?([^=]+)/.exec(arg)

  return match?.[1] ? match[1].toLowerCase() : null
}

const QUIET_NAME = 'silent-debugger-extension-api'

/** Браузер запущен с ключом без плашки. */
export const isQuiet = (args: readonly string[]): boolean =>
  args.some((arg) => switchName(arg) === QUIET_NAME)

/**
 * Ключи, которые перезапуск не переносит. Профиль, приложение (PWA), инкогнито и гость открыли
 * бы одно окно вместо всех окон прошлого запуска, новое окно - лишнее окно поверх них. Запуск
 * без окна (Startup boost Edge при входе в Windows, Chrome в фоне) не восстановил бы ничего, а
 * IDE уже показала бы «без плашки». Восстановление и ключ без плашки добавляются в конце сами.
 */
const DROPPED = new Set([
  'profile-directory',
  'restore-last-session',
  QUIET_NAME,
  'app',
  'app-id',
  'app-launch-url-for-shortcuts-menu-item',
  'new-window',
  'incognito',
  'guest',
  'no-startup-window',
  'win-session-start',
])

/**
 * Ключ, после которого всё до конца строки Chrome считает одним адресом: так Windows открывает
 * ссылку или файл в закрытом браузере (`chrome.exe --single-argument %1`). Дальше ключей нет.
 */
const SINGLE_ARGUMENT = 'single-argument'

/**
 * Аргументы нового запуска: прежние ключи (папка данных, свои ключи человека) - кроме тех, что
 * открыли бы не то, плюс ключ без плашки и восстановление окон. Адреса и файлы (позиционные
 * аргументы, всё после «--») не переносятся: вкладки вернёт восстановление. Ключи между
 * --flag-switches-begin и --flag-switches-end - это chrome://flags, Chrome вписывает их сам
 * при перезапуске после обновления и снова возьмёт из своих настроек.
 */
export const relaunchArgs = (args: readonly string[]): string[] => {
  const kept: string[] = []
  let inFlags = false

  for (const arg of args) {
    const name = switchName(arg)

    if (arg === '--' || name === SINGLE_ARGUMENT) break

    if (name === 'flag-switches-begin') inFlags = true
    else if (name === 'flag-switches-end') inFlags = false
    // -psn_… - номер процесса, который macOS когда-то давала приложению: не ключ Chrome.
    else if (!inFlags && name && !name.startsWith('psn_') && !DROPPED.has(name)) kept.push(arg)
  }

  return [...kept, QUIET_SWITCH, RESTORE_SWITCH]
}

/** Ключи, значение которых - путь или пути через запятую (расширения). */
const PATH_SWITCHES = new Set([
  'user-data-dir',
  'disk-cache-dir',
  'load-extension',
  'disable-extensions-except',
])

/**
 * Пути в ключах - от рабочей папки браузера (мак). Браузер, запущенный из терминала, мог
 * получить `--user-data-dir=chrome-data` относительным путём, а новый запуск идёт через
 * LaunchServices из «/»: тот же ключ открыл бы чужую папку данных.
 */
export const absoluteArgs = (args: readonly string[], cwd: string): string[] =>
  args.map((arg) => {
    const name = switchName(arg)
    const eq = arg.indexOf('=')

    if (!name || eq < 0 || !PATH_SWITCHES.has(name)) return arg

    const paths = arg
      .slice(eq + 1)
      .split(',')
      .map((part) => (part && !posix.isAbsolute(part) ? posix.resolve(cwd, part) : part))

    return `${arg.slice(0, eq + 1)}${paths.join(',')}`
  })

/** Пакет приложения мака по пути главного процесса; не в пакете - null. */
export const macAppOf = (exe: string): string | null =>
  /^(.+\.app)\/Contents\/MacOS\/[^/]+$/.exec(exe)?.[1] ?? null

/**
 * Имя браузера для человека: на маке - имя пакета (Google Chrome.app), на Windows - описание
 * файла из его версии (Google Chrome), нет его - имя файла без .exe.
 */
export const browserName = (exe: string, description?: string | null): string => {
  const app = macAppOf(exe)

  if (app) return basename(app, '.app')

  // Путь Windows режется и по «\»: имя считается и там, где его разбирают не на Windows (тесты).
  return description?.trim() || (exe.split(/[\\/]/).pop() ?? exe).replace(/\.exe$/i, '')
}

/**
 * Родители процессов host этой IDE по выводу `ps -o pid=,ppid=,args=`: обёртка host делает
 * exec, поэтому родитель host - сам браузер. host узнаётся по пути своего host.js в аргументах:
 * у dev и у установленной IDE он свой.
 */
export const hostParents = (psOutput: string, hostJs: string): number[] => {
  const parents = new Set<number>()

  for (const line of psOutput.split('\n')) {
    const match = /^\s*(\d+)\s+(\d+)\s(.*)$/.exec(line)

    if (match?.[3]?.includes(hostJs)) parents.add(Number(match[2]))
  }

  parents.delete(0)
  parents.delete(1)

  return [...parents]
}
