import { it, expect, describe } from 'vitest'

import { parseCliFeatures } from './cli-features'
import { contextWindowEnv, contextWindowArgs } from './context-window'

const NEW_CLI = parseCliFeatures('--autocompact <auto|tokens>  Auto-compact window size')
const OLD_CLI = parseCliFeatures('--safe-mode')

describe('окно контекста процессу CLI (ADR 0267)', () => {
  it('флаг - только выбранному окну и только CLI, который его знает', () => {
    expect(contextWindowArgs(500_000, NEW_CLI)).toEqual(['--autocompact', '500000'])
    expect(contextWindowArgs(null, NEW_CLI)).toEqual([])
    expect(contextWindowArgs(500_000, OLD_CLI)).toEqual([])
  })

  it('переменная оболочки перебила бы флаг: с выбранным окном её нет, без него - как была', () => {
    const env = { PATH: '/bin', CLAUDE_CODE_AUTO_COMPACT_WINDOW: '250000' }

    expect(contextWindowEnv(env, 500_000, NEW_CLI)).toEqual({ PATH: '/bin' })
    expect(contextWindowEnv(env, null, NEW_CLI)).toEqual(env)
    expect(contextWindowEnv(env, 500_000, OLD_CLI)).toEqual(env)
  })
})
