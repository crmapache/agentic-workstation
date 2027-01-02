import { it, expect, describe } from 'vitest'

import { macFront } from './mac-front'
import { isWatchingScreen } from './person-watch'

const isMac = process.platform === 'darwin'

// Настоящие NSWorkspace, доступность и pmset через koffi и процесс, только чтение: ловит типы, которые
// система отдаёт на самом деле.
describe.skipIf(!isMac)('the window in front of this mac (ADR 0322), read side', () => {
  it('is known, and lets go of what the system keeps it by', () => {
    const window = macFront()

    // Без сеанса на экране (ssh, запертый мак) окна впереди нет.
    if (!window) return

    expect(window.isOwn).toBe(false)
    window.release()
    expect(() => window.release()).not.toThrow()
  })

  it('tells whether something keeps the display on', async () => {
    expect(typeof (await isWatchingScreen())).toBe('boolean')
  })
})

/**
 * Возвращается то окно, что и так впереди. Человек, который в этот миг переключает приложения, увидел
 * бы прежнее, поэтому только по переменной AGENTIC_WORKSTATION_COMPUTER_E2E=1.
 */
describe.skipIf(!isMac || process.env['AGENTIC_WORKSTATION_COMPUTER_E2E'] !== '1')(
  'the window in front of this mac comes back',
  () => {
    it('to where it already is', () => {
      const window = macFront()

      expect(window?.bringBack() ?? true).toBe(true)
      window?.release()
    })
  },
)
