import { it, vi, expect, describe } from 'vitest'

import type { CliMessage } from '../claude/cli/cli-messages'
import { idleAfterTurn } from './run-idle'

const message = (value: object) => value as CliMessage
const result = message({ type: 'result', result: 'done' })
const tasks = (list: object[]) =>
  message({ type: 'system', subtype: 'background_tasks_changed', tasks: list })

describe('работа прогона без вкладки встала (ADR 0273)', () => {
  it('ход кончился без фона - встала', () => {
    const idle = vi.fn()
    const read = idleAfterTurn(idle)

    read(message({ type: 'assistant', message: {} }))
    expect(idle).not.toHaveBeenCalled()
    read(result)
    expect(idle).toHaveBeenCalledTimes(1)
  })

  it('ход кончился, а субагент ещё работает - не встала, пока не кончится ход с его отчётом', () => {
    const idle = vi.fn()
    const read = idleAfterTurn(idle)

    read(tasks([{ task_id: 't1', task_type: 'local_agent' }]))
    read(result)
    expect(idle).not.toHaveBeenCalled()

    read(tasks([]))
    read(result)
    expect(idle).toHaveBeenCalledTimes(1)
  })
})
