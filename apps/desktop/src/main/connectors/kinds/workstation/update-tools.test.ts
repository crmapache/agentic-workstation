import { it, vi, expect, describe } from 'vitest'

import type { WorkstationPorts } from '../../../workstation/workstation-link'
import { UPDATE_TOOLS } from './update-tools'

const call = { launch: null, signal: undefined }

describe('check_updates', () => {
  it('проверяет сейчас и говорит, какая версия стоит и что нашлось; без вопроса человеку', async () => {
    const check = vi.fn(() => Promise.resolve({ kind: 'offered' as const, version: '0.1.76' }))
    const ports = { updates: { currentVersion: '0.1.75', check } } as unknown as WorkstationPorts
    const [tool] = UPDATE_TOOLS

    expect(tool?.name).toBe('check_updates')
    expect(tool?.access).toBe('read')
    expect(await tool?.run({}, ports, call)).toEqual({
      installed: '0.1.75',
      kind: 'offered',
      version: '0.1.76',
    })
    expect(check).toHaveBeenCalledTimes(1)
  })
})
