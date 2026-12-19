import { it, expect, describe } from 'vitest'

import { CODEX_CAPABILITIES, OPENCODE_CAPABILITIES } from '@shared/panel-capabilities'

import { offersRow } from './SettingsList.utils'

describe('строки экрана Settings', () => {
  it('Usage meters без показаний не видна: экран открылся бы пустым', () => {
    expect(offersRow('meters', CODEX_CAPABILITIES, false)).toBe(false)
    expect(offersRow('meters', CODEX_CAPABILITIES, true)).toBe(true)
  })

  it('экраны того, чего провайдер не умеет, не видны', () => {
    expect(offersRow('presets', OPENCODE_CAPABILITIES, true)).toBe(false)
    expect(offersRow('presets', CODEX_CAPABILITIES, true)).toBe(true)
  })
})
