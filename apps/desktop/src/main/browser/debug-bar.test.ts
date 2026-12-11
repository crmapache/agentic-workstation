import { rm, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, expect, describe } from 'vitest'

import {
  isQuiet,
  macAppOf,
  browserName,
  hostParents,
  absoluteArgs,
  QUIET_SWITCH,
  relaunchArgs,
  RESTORE_SWITCH,
} from './debug-bar'
import { fileQuitAsks } from './debug-bar-asks'
import { waiterScripts } from './debug-bar-launch'
import { parseWindowsBrowsers } from './debug-bar-processes'
import { parseProcArgs } from './proc-args'
import { quoteWindowsArg, splitWindowsCommandLine } from './win-command-line'

describe('ключ без плашки отладчика', () => {
  it('узнаётся в любом регистре и с одним дефисом, как его принимает Chrome', () => {
    expect(isQuiet(['--silent-debugger-extension-api'])).toBe(true)
    expect(isQuiet(['-Silent-Debugger-Extension-API'])).toBe(true)
    expect(isQuiet(['--user-data-dir=/tmp/x'])).toBe(false)
    expect(isQuiet([])).toBe(false)
  })
})

describe('аргументы нового запуска', () => {
  it('Chrome из Dock: только ключ без плашки и восстановление окон', () => {
    expect(relaunchArgs([])).toEqual([QUIET_SWITCH, RESTORE_SWITCH])
  })

  it('папка данных и свои ключи человека остаются, профиль, адреса и chrome://flags - нет', () => {
    expect(
      relaunchArgs([
        '--user-data-dir=/Users/me/Library/Application Support/Chrome Work',
        '--profile-directory=Profile 3',
        '--force-dark-mode',
        '--flag-switches-begin',
        '--enable-features=Foo',
        '--flag-switches-end',
        '--restore-last-session',
        'https://example.com',
        '-psn_0_12345',
      ]),
    ).toEqual([
      '--user-data-dir=/Users/me/Library/Application Support/Chrome Work',
      '--force-dark-mode',
      QUIET_SWITCH,
      RESTORE_SWITCH,
    ])
  })

  it('ключ без плашки не удваивается, а всё после «--» - адреса, не ключи', () => {
    expect(relaunchArgs(['--silent-debugger-extension-api', '--', '--not-a-switch'])).toEqual([
      QUIET_SWITCH,
      RESTORE_SWITCH,
    ])
  })

  it('приложение (PWA) и новое окно не переносятся: восстановление откроет все окна', () => {
    expect(relaunchArgs(['--app-id=abc', '--new-window', '--App=https://x.com'])).toEqual([
      QUIET_SWITCH,
      RESTORE_SWITCH,
    ])
  })

  it('Windows открыл ссылку в закрытом браузере (--single-argument): дальше ключей нет', () => {
    const [, ...args] = splitWindowsCommandLine(
      '"C:\\Chrome\\chrome.exe" --single-argument https://a.b/c d --not-a-switch',
    )

    expect(relaunchArgs(args)).toEqual([QUIET_SWITCH, RESTORE_SWITCH])
  })

  it('запуск без окна, инкогнито и гость не переносятся: окна человека не вернулись бы', () => {
    expect(
      relaunchArgs([
        '--no-startup-window',
        '--win-session-start',
        '/prefetch:5',
        '--incognito',
        '--guest',
      ]),
    ).toEqual([QUIET_SWITCH, RESTORE_SWITCH])
  })
})

describe('пути в ключах от рабочей папки браузера', () => {
  it('относительная папка данных и расширения - от рабочей папки, абсолютные - как есть', () => {
    expect(
      absoluteArgs(
        [
          '--user-data-dir=chrome-data',
          '--load-extension=ext,/abs/ext',
          '--force-dark-mode',
          '--disk-cache-dir=/tmp/cache',
        ],
        '/Users/me/dev',
      ),
    ).toEqual([
      '--user-data-dir=/Users/me/dev/chrome-data',
      '--load-extension=/Users/me/dev/ext,/abs/ext',
      '--force-dark-mode',
      '--disk-cache-dir=/tmp/cache',
    ])
  })
})

describe('имя и пакет браузера', () => {
  it('на маке - пакет приложения и его имя', () => {
    const exe = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

    expect(macAppOf(exe)).toBe('/Applications/Google Chrome.app')
    expect(browserName(exe)).toBe('Google Chrome')
  })

  it('вне пакета - null; на Windows - описание файла, без него - имя без .exe', () => {
    expect(macAppOf('/usr/bin/chromium')).toBeNull()
    expect(
      browserName('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'Google Chrome'),
    ).toBe('Google Chrome')
    expect(browserName('C:\\Brave\\brave.exe', '  ')).toBe('brave')
  })
})

describe('родители процессов host', () => {
  const hostJs = '/Users/me/.agentic-workstation/native-host/installed/host.js'
  const ps = [
    '  501   1 /Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    ` 900 501 /Applications/Agentic Workstation.app/Contents/MacOS/Agentic Workstation ${hostJs} --socket /x.sock chrome-extension://abc/`,
    ` 901 501 /Applications/Agentic Workstation.app/Contents/MacOS/Agentic Workstation ${hostJs} --socket /x.sock chrome-extension://abc/`,
    ' 950 777 /Electron /Users/me/.agentic-workstation/native-host/dev/host.js --socket /y.sock',
    ' 960   1 /bin/zsh',
  ].join('\n')

  it('браузер с несколькими профилями - один раз; host другой IDE (dev) не наш', () => {
    expect(hostParents(ps, hostJs)).toEqual([501])
  })

  it('host, уже отданный launchd (родитель 1), - не браузер', () => {
    expect(hostParents(` 900   1 /IDE ${hostJs}`, hostJs)).toEqual([])
  })
})

describe('командная строка Windows', () => {
  it('программа в кавычках и ключ с пробелом в кавычках', () => {
    expect(
      splitWindowsCommandLine(
        '"C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe" --profile-directory="Profile 1" --flag',
      ),
    ).toEqual([
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      '--profile-directory=Profile 1',
      '--flag',
    ])
  })

  it('обратные слэши и кавычки - по правилам CommandLineToArgvW', () => {
    expect(splitWindowsCommandLine('chrome.exe a\\\\"b c" d\\"e "f""g" h\\i')).toEqual([
      'chrome.exe',
      'a\\b c',
      'd"e',
      'f"g',
      'h\\i',
    ])
  })

  it('ответ PowerShell - браузеры; без командной строки (чужой процесс) - пропуск', () => {
    const json = JSON.stringify([
      {
        pid: 42,
        exe: 'C:\\Chrome\\chrome.exe',
        commandLine: '"C:\\Chrome\\chrome.exe" --user-data-dir="C:\\Data dir"',
        description: 'Google Chrome',
        started: '134100000000000000',
      },
      { pid: 43, exe: null, commandLine: null, description: null, started: null },
    ])

    expect(parseWindowsBrowsers(json)).toEqual([
      {
        pid: 42,
        exe: 'C:\\Chrome\\chrome.exe',
        args: ['--user-data-dir=C:\\Data dir'],
        name: 'Google Chrome',
        started: '134100000000000000',
      },
    ])
    expect(parseWindowsBrowsers('')).toEqual([])
    // Не разобрался - null: окно оставит прежний список.
    expect(parseWindowsBrowsers('not json')).toBeNull()
  })

  it('аргумент в кавычках читается обратно тем же - и Chrome, и splitWindowsCommandLine', () => {
    const args = [
      '--user-data-dir=C:\\Data dir',
      'plain',
      'a"b',
      'trailing\\',
      'spaced trailing\\',
      '',
      'C:\\no\\spaces\\',
    ]
    const line = ['chrome.exe', ...args.map(quoteWindowsArg)].join(' ')

    expect(splitWindowsCommandLine(line).slice(1)).toEqual(args)
  })
})

describe('помощник, который ждёт за IDE', () => {
  const browser = {
    pid: 501,
    exe: "/Applications/Bob's Chrome.app/Contents/MacOS/Google Chrome",
    args: ['--user-data-dir=/Users/me/Library/Application Support/Chrome Work'],
    name: 'Google Chrome',
    started: '1.2',
  }

  it('мак: ждёт выхода до срока и запускает приложение через open, кавычки не ломаются', () => {
    const script = waiterScripts.mac(browser, 120)

    expect(script).toContain('while kill -0 501 2>/dev/null; do')
    expect(script).toContain('$(( $(date +%s) + 120 ))')
    expect(script).toContain(
      "exec open -na '/Applications/Bob'\\''s Chrome.app' --args '--user-data-dir=/Users/me/Library/Application Support/Chrome Work' '--silent-debugger-extension-api' '--restore-last-session'",
    )
  })

  it('Windows: аргументы одной строкой с кавычками там, где пробел', () => {
    const script = waiterScripts.windows(
      { ...browser, exe: 'C:\\Chrome\\chrome.exe', args: ['--user-data-dir=C:\\Data dir'] },
      60,
    )

    expect(script).toContain('Get-Process -Id 501')
    expect(script).toContain(
      `Start-Process -FilePath 'C:\\Chrome\\chrome.exe' -ArgumentList '"--user-data-dir=C:\\Data dir" --silent-debugger-extension-api --restore-last-session'`,
    )
  })
})

describe('общий файл перезапусков', () => {
  it('пишет, читает и стирает; битый файл - как пустой; старые записи не копятся', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'aw-asks-'))
    const path = join(dir, 'browser', 'restarts.json')
    let now = 1_000_000
    const asks = fileQuitAsks(path, () => now)

    try {
      await asks.put('501@1.2', { asked: true, owner: 77, at: now })
      expect(await asks.get('501@1.2')).toEqual({ asked: true, owner: 77, at: now })

      await asks.remove('501@1.2')
      expect(await asks.get('501@1.2')).toBeNull()

      await asks.put('502@1.2', { asked: true, owner: null, at: now })
      now += 25 * 60 * 60_000
      expect(await asks.get('502@1.2')).toBeNull()

      await writeFile(path, '{broken')
      expect(await asks.get('501@1.2')).toBeNull()
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})

describe('аргументы процесса мака (KERN_PROCARGS2)', () => {
  const procargs = (argc: number, parts: string[], tail = 'PATH=/bin\0') => {
    const count = Buffer.alloc(4)

    count.writeInt32LE(argc)

    return Buffer.concat([count, Buffer.from(parts.join('\0') + '\0' + tail)])
  }

  it('путь программы, нули выравнивания и argv - по отдельности, окружение не читается', () => {
    const exe = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
    const buffer = procargs(2, [`${exe}\0\0\0`, exe, '--user-data-dir=/a b'])

    expect(parseProcArgs(buffer, buffer.length)).toEqual({
      exe,
      argv: [exe, '--user-data-dir=/a b'],
    })
  })

  it('обрезанный ответ - null', () => {
    const buffer = procargs(3, ['/x', '/x'], '')

    expect(parseProcArgs(buffer, buffer.length)).toBeNull()
    expect(parseProcArgs(Buffer.alloc(2), 2)).toBeNull()
  })
})
