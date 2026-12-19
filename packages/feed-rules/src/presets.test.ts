import { it, expect, describe } from 'vitest'

import { activePreset } from './presets'

const fast = { model: 'sonnet', effort: 'low', mode: 'acceptEdits' }
const deep = { model: 'opus', effort: 'max', mode: 'bypassPermissions' }
const plan = { model: 'opus', effort: 'max', mode: 'plan' }

describe('какой пресет горит (ADR 0096)', () => {
  it('горит пресет с моделью и усилием; режим в счёт не идёт', () => {
    const presets = [fast, deep]

    expect(activePreset(presets, deep)).toBe(1)
    // Shift+Tab в план после нажатия - кнопка не гаснет.
    expect(activePreset(presets, { ...deep, mode: 'plan' })).toBe(1)
    // Модель или усилие сменили руками мимо пресетов - не горит ни одна.
    expect(activePreset(presets, { ...deep, effort: 'high' })).toBe(-1)
    expect(activePreset(presets, { ...fast, model: 'haiku' })).toBe(-1)
    // Руками пришли ровно к другому пресету - горит он.
    expect(activePreset(presets, { ...fast, mode: 'default' })).toBe(0)
  })

  it('двое с той же моделью и усилием - горит тот, у кого совпал и режим, иначе первый', () => {
    const presets = [deep, plan]

    expect(activePreset(presets, plan)).toBe(1)
    expect(activePreset(presets, deep)).toBe(0)
    expect(activePreset(presets, { ...plan, mode: 'default' })).toBe(0)
  })

  it('из равных быстрый режим весит больше режима (ADR 0248)', () => {
    const astra = { ...deep, fast: false }
    const astraFast = { ...plan, fast: true }
    const presets = [astra, astraFast]

    expect(activePreset(presets, { ...deep, fast: true })).toBe(1)
    expect(activePreset(presets, { ...plan, fast: false })).toBe(0)
    expect(activePreset(presets, { ...plan, fast: true })).toBe(1)
    // Сторона без быстрого режима - как выключенный.
    expect(activePreset(presets, deep)).toBe(0)
  })

  it('«по умолчанию» - тоже значение: null совпадает только с null', () => {
    const plain = { model: null, effort: null, mode: 'default' }

    expect(activePreset([plain], { model: null, effort: null, mode: 'plan' })).toBe(0)
    expect(activePreset([plain], { model: 'opus', effort: null, mode: 'default' })).toBe(-1)
  })

  it('«как в IDE» телефона (пустые строки) не совпадает ни с одним', () => {
    const asInIde = { model: '', effort: '', mode: '' }

    expect(activePreset([deep, { model: null, effort: null, mode: 'default' }], asInIde)).toBe(-1)
    expect(activePreset([], asInIde)).toBe(-1)
  })
})
