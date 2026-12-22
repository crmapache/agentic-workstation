import { rm, chmod, utimes, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, expect, describe, afterEach, beforeEach } from 'vitest'

import { readFeatures } from './cli-locator'

/** Программа вместо CLI: на `--help` печатает то, что велел тест. */
describe.skipIf(process.platform === 'win32')('возможности версии CLI', () => {
  let dir = ''
  let binary = ''
  const env = { PATH: process.env['PATH'] ?? '' }

  /** Поставить «версию»: у каждой своя дата файла, как после обновления. */
  const install = async (help: string, version: number) => {
    await writeFile(binary, `#!/bin/sh\nprintf '%s' '${help}'\n`)
    await chmod(binary, 0o755)
    await utimes(binary, version, version)
  }

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'aw-cli-features-'))
    binary = join(dir, 'claude')
  })

  afterEach(() => rm(dir, { recursive: true, force: true }))

  it('обновили при открытой IDE - возможности новой версии, а не прежней', async () => {
    await install('--safe-mode', 1_000)
    expect(await readFeatures(binary, env)).toMatchObject({ autoCompactWindow: false })

    await install('--safe-mode --autocompact <auto|tokens>', 2_000)
    expect(await readFeatures(binary, env)).toMatchObject({ autoCompactWindow: true })
  })

  it('не ответила - не «ничего не умеет»: спрашивается ещё раз', async () => {
    await install('', 1_000)
    expect(await readFeatures(binary, env)).toBeNull()

    await install('--autocompact <auto|tokens>', 1_000)
    expect(await readFeatures(binary, env)).toMatchObject({ autoCompactWindow: true })
  })
})
