import type { DeskPort, DeskSources } from '../bridge/desk-ports'

/**
 * Стол IDE для тестов моста (ADR 0259-0261): каждая область кладёт свою подделку (fake-tasks.ts,
 * fake-vault.ts, fake-git.ts), а чего тест не дал, то бросает - вызов мимо подделки виден сразу.
 */
const missing = (area: string) =>
  new Proxy(
    {},
    {
      get: (_target, name) => () => {
        throw new Error(`fake desk: ${area}.${String(name)} не подделан`)
      },
    },
  )

export const fakeDesk = (parts: Partial<DeskSources> = {}): DeskPort => ({
  sources: {
    tasks: parts.tasks ?? (missing('tasks') as DeskSources['tasks']),
    vault: parts.vault ?? (missing('vault') as DeskSources['vault']),
    git: parts.git ?? (missing('git') as DeskSources['git']),
    computer: parts.computer ?? { view: () => null, holding: () => null, control: () => null },
  },
  tasks: 1,
  vault: 1,
})
