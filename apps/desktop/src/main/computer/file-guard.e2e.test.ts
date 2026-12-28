import { execFile } from 'node:child_process'
import { rm, mkdir, mkdtemp, realpath, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, expect, afterAll, describe, beforeAll } from 'vitest'

import { macFilePanel } from './ax-file-panel'
import { macFocusedText } from './ax-text'
import { macInput } from './cg-events'
import { LIVE_MOTION, ComputerHand } from './computer-hand'
import { MAC_KEYMAP, parseChord } from './computer-keys'
import { FileGuard } from './file-guard'

/**
 * Окно выбора файла вживую (ADR 0302): настоящее окно macOS, которое открывает osascript, узнаётся по
 * метке, рука набирает путь к копии, и окно отдаёт ровно её. Запуск -
 * AGENTIC_WORKSTATION_COMPUTER_E2E=1; нужен «Универсальный доступ». Клавиатуру во время прогона не
 * трогать: она у окна на несколько секунд.
 */
const isWanted =
  process.env['AGENTIC_WORKSTATION_COMPUTER_E2E'] === '1' && process.platform === 'darwin'

const signal = new AbortController().signal
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** Окно системы из AppleScript; ответ - что выбрал человек или рука, отмена - ''. */
const dialog = (script: string) =>
  new Promise<string>((resolve) => {
    execFile(
      'osascript',
      // Сам osascript вперёд не выходит, и клавиатура осталась бы у чужого окна.
      ['-e', `tell application "System Events"\nactivate\n${script}\nend tell`],
      { timeout: 30_000 },
      (_error, stdout) => resolve(stdout.trim()),
    )
  })

const until = async (isDone: () => boolean) => {
  for (let tries = 0; tries < 60 && !isDone(); tries += 1) await pause(100)

  return isDone()
}

describe.skipIf(!isWanted)('окно выбора файла вживую (ADR 0302)', () => {
  const input = {
    ...macInput,
    screenText: { focused: macFocusedText, conversation: () => [] },
  }
  const hand = new ComputerHand(input, LIVE_MOTION, MAC_KEYMAP, () => false)
  const guard = new FileGuard({
    panel: macFilePanel,
    hand,
    keys: MAC_KEYMAP,
    hasGoToFolder: true,
    elementAt: undefined,
  })
  let dir = ''
  let copy = ''

  beforeAll(async () => {
    dir = await realpath(await mkdtemp(join(tmpdir(), 'aw shelf ')))
    copy = join(dir, 'Application Support', 'file', 'Счёт MZ4 (december).pdf')
    await mkdir(join(copy, '..'), { recursive: true })
    await writeFile(copy, 'x')
    // Соседи с похожими именами: подсказка окна не должна увести на них.
    await writeFile(join(copy, '..', 'Счёт MZ4 (december) old.pdf'), 'x')
    await writeFile(join(copy, '..', 'Счёт MZ4.pdf'), 'x')
  })

  afterAll(() => rm(dir, { recursive: true, force: true }))

  it('путь набирает рука, и окно отдаёт ровно эту копию', async () => {
    const chosen = dialog('POSIX path of (choose file)')

    expect(await until(macFilePanel.hasFocus)).toBe(true)
    await pause(500)
    expect(() => guard.beforeTyping()).toThrow(/call attach_file/)
    await expect(guard.attach(copy, 'invoice', signal)).resolves.toMatch(/Picked/)
    expect((await chosen).normalize('NFC')).toBe(copy.normalize('NFC'))
    expect(macFilePanel.hasFocus()).toBe(false)
  }, 40_000)

  it('окно сохранения - не окно выбора: туда файл кладут, а не берут', async () => {
    const chosen = dialog('POSIX path of (choose file name)')

    // Поле имени получило фокус - окно сохранения на экране.
    await until(() => macFocusedText()?.kind === 'line')
    await pause(500)
    expect(macFilePanel.hasFocus()).toBe(false)
    await hand.press(parseChord('escape', MAC_KEYMAP), 1, signal)
    expect(await chosen).toBe('')
  }, 40_000)
})
