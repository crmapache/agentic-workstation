import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

import { it, expect, describe } from 'vitest'

import { macScrollAt } from './ax-scroll'

/**
 * Строка о прокрутке вживую (ADR 0216): окно Finder с длинным списком, точка посреди списка -
 * доступность macOS говорит, сколько его ниже. Запуск - AGENTIC_WORKSTATION_COMPUTER_E2E=1, нужен
 * «Универсальный доступ» для того, кто запускает тест. Открывает и закрывает своё окно Finder.
 */

const run = promisify(execFile)

const isWanted = process.env['AGENTIC_WORKSTATION_COMPUTER_E2E'] === '1'

/** Длинная папка, которая есть на любом маке. */
const FOLDER = '/System/Library/Frameworks'

const finder = (script: string) =>
  run('osascript', ['-e', `tell application "Finder" to ${script}`])

describe.skipIf(!isWanted || process.platform !== 'darwin')('прокрутка под точкой (macOS)', () => {
  it('список Finder: в начале, ниже - много экранов', async () => {
    await finder(`make new Finder window to (POSIX file "${FOLDER}")`)
    await finder('set current view of front window to list view')
    await finder('set bounds of front window to {200, 200, 900, 700}')
    await finder('activate')
    await new Promise((resolve) => setTimeout(resolve, 800))

    try {
      const scroll = macScrollAt({ x: 550, y: 480 })

      expect(scroll).not.toBeNull()
      expect(scroll?.above).toBeLessThan(5)
      expect((scroll?.below ?? 0) / (scroll?.view ?? 1)).toBeGreaterThan(2)
    } finally {
      await finder('close front window')
    }
  })
})
