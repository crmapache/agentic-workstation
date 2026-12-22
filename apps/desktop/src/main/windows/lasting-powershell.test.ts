import { it, expect, describe } from 'vitest'

import { lastingBody, lastingLauncher } from './lasting-powershell'

describe('скрипт PowerShell, который переживает IDE (ADR 0272)', () => {
  const dir = "C:\\Users\\Олег O'Neil\\AppData\\Local\\Temp"
  const launcher = lastingLauncher(dir, 'agentic-workstation-update-1a2b3c4d.ps1')

  it('поднимает второй PowerShell через Start-Process, скрытым и из рабочей папки', () => {
    expect(launcher).toContain('Start-Process -FilePath ')
    expect(launcher).toContain('\\WindowsPowerShell\\v1.0\\powershell.exe')
    expect(launcher).toContain('-WindowStyle Hidden')
    expect(launcher).toContain("-WorkingDirectory 'C:\\Users\\Олег O''Neil\\AppData\\Local\\Temp'")
    // Не поднялся - код выхода не 0, и IDE узнаёт об этом сразу, а не по сроку.
    expect(launcher).toContain('-ErrorAction Stop')
  })

  it('аргументы второго - без пробелов и двойных кавычек: Start-Process склеивает их как есть', () => {
    const args = /-ArgumentList (.+?) -WorkingDirectory/.exec(launcher)?.[1] ?? ''

    expect(args.split(',')).toEqual([
      "'-NoProfile'",
      "'-NonInteractive'",
      "'-ExecutionPolicy'",
      "'Bypass'",
      "'-File'",
      "'agentic-workstation-update-1a2b3c4d.ps1'",
    ])
    expect(launcher).not.toContain('"')
  })

  it('скрипт первым делом говорит, что пошёл, и только потом работает', () => {
    const body = lastingBody("C:\\O'Neil\\x.ready", "Write-Output 'work'")

    expect(body.split('\n')).toEqual([
      "Set-Content -LiteralPath 'C:\\O''Neil\\x.ready' -Value $PID -Encoding ASCII",
      'Remove-Item -LiteralPath $PSCommandPath -Force -ErrorAction SilentlyContinue',
      "Write-Output 'work'",
    ])
  })
})
