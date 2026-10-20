import { it, expect, describe } from 'vitest'

import { improveArgs } from './prompt-improver'

const HELP =
  '--tools --model --fallback-model --effort --system-prompt --safe-mode --setting-sources'

describe('improveArgs', () => {
  it('без --tools не запускает вовсе: переписчик с инструментами - агент', () => {
    expect(improveArgs('--model --effort', 'all')).toBeNull()
  })

  it('«все слои» - флага слоёв нет, как у процесса разговора', () => {
    expect(improveArgs(HELP, 'all')).not.toContain('--setting-sources')
  })

  it('выбранные слои проекта едут тем же словом, что и у разговоров', () => {
    const args = improveArgs(HELP, 'user') ?? []

    expect(
      args.slice(args.indexOf('--setting-sources'), args.indexOf('--setting-sources') + 2),
    ).toEqual(['--setting-sources', 'user'])
    expect(improveArgs(HELP, 'noLocal')).toContain('user,project')
  })

  it('CLI, который флага не знает, его не получает: иначе он не стартует', () => {
    expect(improveArgs('--tools --model', 'user')).not.toContain('--setting-sources')
  })
})
