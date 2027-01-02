import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

import { IS_WINDOWS } from '../platform'
import { ES_DISPLAY_REQUIRED, SYSTEM_EXECUTION_STATE } from './win-input.constants'
import { winStructs } from './win-structs'

const run = promisify(execFile)

/**
 * Программы, которые держат дисплей включённым всегда, по просьбе человека или скрипта: о том, что
 * он смотрит на экран, они не говорят.
 */
const KEEP_AWAKE_TOOLS = new Set([
  'caffeinate',
  'Amphetamine',
  'KeepingYouAwake',
  'Lungo',
  'Theine',
  'Caffeine',
])

/** Строка `pmset -g assertions`: «pid 1209(Google Chrome): [0x…] 00:01:07 NoDisplaySleepAssertion named: …». */
const DISPLAY_HOLD =
  /^\s*pid (\d+)\((.+?)\): \[0x[0-9a-f]+\] \S+ (?:PreventUserIdleDisplaySleep|NoDisplaySleepAssertion) /

/**
 * Идёт ли на маке видео или звонок (ADR 0322): плеер, браузер и звонилка просят систему не гасить
 * дисплей. Свой процесс не в счёт: чтение календаря по экрану держит дисплей само (ADR 0177).
 */
export const isDisplayHeld = (assertions: string, ownPid: number): boolean =>
  assertions.split('\n').some((line) => {
    const [, pid, program] = DISPLAY_HOLD.exec(line) ?? []

    return program !== undefined && Number(pid) !== ownPid && !KEEP_AWAKE_TOOLS.has(program)
  })

const isHeldOnMac = async (): Promise<boolean> => {
  const { stdout } = await run('/usr/bin/pmset', ['-g', 'assertions'], { encoding: 'utf8' })

  return isDisplayHeld(stdout, process.pid)
}

let executionState: ((state: number[]) => number) | null = null

/**
 * Windows говорит только «кто-то держит дисплей», без имени программы: PowerToys Awake выглядит
 * как видео, и отсчёта с ним не будет - просьба дождётся ответа.
 */
const isHeldOnWindows = (): boolean => {
  executionState ??= (() => {
    const { koffi } = winStructs()
    const call = koffi
      .load('powrprof.dll')
      .func('CallNtPowerInformation', 'int32', [
        'int32',
        'void *',
        'uint32',
        koffi.out(koffi.pointer('uint32')),
        'uint32',
      ])

    return (state) => Number(call(SYSTEM_EXECUTION_STATE, null, 0, state, 4))
  })()

  const state = [0]

  return executionState(state) === 0 && ((state[0] ?? 0) & ES_DISPLAY_REQUIRED) !== 0
}

/** Смотрит ли человек видео или говорит в звонке: мышь молчит, а он за компьютером. */
export const isWatchingScreen = (): Promise<boolean> =>
  IS_WINDOWS ? Promise.resolve().then(isHeldOnWindows) : isHeldOnMac()
