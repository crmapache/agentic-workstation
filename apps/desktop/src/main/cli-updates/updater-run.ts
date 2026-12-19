import { spawn } from 'node:child_process'
import { homedir } from 'node:os'

import { MINUTE_MS } from '@shared/time-units'

import { SPAWN_DETACHED } from '../platform'
import { ProcessGroup } from '../process/process-group'
import type { Environment } from '../process/shell-env'
import { launchTarget } from '../windows/cmd-launch'

/** Установщик дольше этого - завис (ждёт ввода, сеть встала): гасится, обновление - сбой. */
const UPDATER_TIMEOUT_MS = 15 * MINUTE_MS

/** Управляющие последовательности терминала: цвет, стирание строки, движение курсора. */
const ESCAPES = new RegExp(`${String.fromCharCode(27)}\\[[0-9;?]*[A-Za-z]`, 'g')

/** Что запустить: найденный CLI провайдера и окружение, с которым его запускает IDE. */
export type UpdaterTarget = { binary: string; env: Environment; args: readonly string[] }

/** Чем кончился установщик: код выхода (null - не запустился или погашен) и последняя строка. */
export type UpdaterEnd = { code: number | null; last: string; timedOut: boolean }

/**
 * Строки вывода по мере прихода: перевод строки и возврат каретки (полоса загрузки перерисовывает
 * строку через \r) режут одинаково, цвет и движение курсора снимаются, пустые - мимо.
 */
export const outputLines = (chunk: string): string[] =>
  chunk
    .replace(ESCAPES, '')
    .split(/[\r\n]+/)
    .map((line) => line.trim())
    .filter(Boolean)

/**
 * Собственный установщик CLI провайдера (`claude update`, `codex update`…) - ADR 0251. Без ввода:
 * stdin закрыт сразу, и вопрос «обновить?» получает конец ввода, а не висит; флаги без вопросов
 * задаёт таблица источников. Своя группа процессов: выход из IDE ждёт её, как других детей IDE.
 * Обёртка npm на Windows - через cmd.exe (launchTarget). Цвета просим не слать (NO_COLOR):
 * строки идут человеку в плашку.
 */
export const runUpdater = (
  target: UpdaterTarget,
  onLine: (line: string) => void,
): Promise<UpdaterEnd> =>
  new Promise((resolve) => {
    const { file, args, verbatim } = launchTarget(target.binary, target.args)
    let last = ''
    let timedOut = false
    let child: ReturnType<typeof spawn>

    try {
      child = spawn(file, args, {
        cwd: homedir(),
        env: { ...target.env, NO_COLOR: '1' },
        detached: SPAWN_DETACHED,
        windowsVerbatimArguments: verbatim,
        stdio: ['pipe', 'pipe', 'pipe'],
      })
    } catch (error) {
      resolve({
        code: null,
        last: error instanceof Error ? error.message : String(error),
        timedOut,
      })

      return
    }

    child.stdin?.on('error', () => undefined).end()

    const group = new ProcessGroup(child)
    const timer = setTimeout(() => {
      timedOut = true
      group.kill()
    }, UPDATER_TIMEOUT_MS)
    const take = (chunk: string) => {
      for (const line of outputLines(chunk)) {
        last = line
        onLine(line)
      }
    }

    child.stdout?.setEncoding('utf8').on('data', take)
    child.stderr?.setEncoding('utf8').on('data', take)
    child.once('error', (error) => {
      clearTimeout(timer)
      resolve({ code: null, last: error.message, timedOut })
    })
    child.once('close', (code) => {
      clearTimeout(timer)
      resolve({ code, last, timedOut })
    })
  })
