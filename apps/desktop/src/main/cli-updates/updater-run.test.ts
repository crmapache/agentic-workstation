import { rm, chmod, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, expect, describe } from 'vitest'

import { IS_WINDOWS } from '../platform'
import { runUpdater, outputLines } from './updater-run'

const ESC = String.fromCharCode(27)

describe('установщик CLI (ADR 0251)', () => {
  it('строки вывода: \\r полосы загрузки режет как перевод строки, цвет снят, пустых нет', () => {
    expect(outputLines(`${ESC}[32m==> Fetching codex${ESC}[0m\n\n 10%\r 55%\r100%\n`)).toEqual([
      '==> Fetching codex',
      '10%',
      '55%',
      '100%',
    ])
  })

  it.skipIf(IS_WINDOWS)(
    'настоящий процесс: без ввода, строки по мере вывода, код выхода',
    async () => {
      const dir = await mkdtemp(join(tmpdir(), 'updater-run-'))
      const script = join(dir, 'fake-cli')

      // Вопрос «обновить?» получает конец ввода и не висит.
      await writeFile(
        script,
        '#!/bin/sh\necho "Checking for updates"\nread answer\necho "answer:[$answer]" >&2\nexit 3\n',
      )
      await chmod(script, 0o755)

      const lines: string[] = []
      const end = await runUpdater(
        { binary: script, env: process.env as Record<string, string>, args: [] },
        (line) => lines.push(line),
      )

      expect(lines).toEqual(['Checking for updates', 'answer:[]'])
      expect(end).toEqual({ code: 3, last: 'answer:[]', timedOut: false })
      await rm(dir, { recursive: true, force: true })
    },
  )
})
