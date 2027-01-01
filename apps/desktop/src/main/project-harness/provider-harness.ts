import { holdsProjectHarness } from '@shared/project-harness'
import type { ProviderId } from '@shared/providers'
import { sharedKeyIdOf } from '@shared/shared-account'

import { HarnessRefusal } from './harness-refusal'
import type { HarnessPolicies } from './project-harness'
import { harnessEnv } from './project-harness'

/** Настройка проекта глазами одного провайдера (ADR 0319). */
export type ProviderHarness = {
  /** Отрезан ли в проекте личный слой. */
  isIsolated: (projectPath: string) => boolean
  /**
   * Можно ли провайдеру работать в проекте на этом аккаунте; нельзя - HarnessRefusal. Чужой
   * аккаунт по ключу (ADR 0309) собрал бы харнес заново, со слоем человека.
   */
  admit: (projectPath: string, accountId: string) => void
  /** Командам человека в чате («!») - отпечаток подтверждённого HARNESS.md. */
  env: (projectPath: string) => Record<string, string>
}

/** policies берётся при вопросе: хост панели собирается раньше, чем у неё есть поля. */
export const providerHarness = (
  provider: ProviderId,
  policies: () => HarnessPolicies,
): ProviderHarness => ({
  isIsolated: (projectPath) => policies().isIsolated(projectPath),
  env: (projectPath) => harnessEnv(policies(), projectPath),
  admit: (projectPath, accountId) => {
    if (!policies().policyOf(projectPath)) return
    if (!holdsProjectHarness(provider)) throw new HarnessRefusal('provider')
    if (sharedKeyIdOf(accountId) !== null) throw new HarnessRefusal('shared-account')
  },
})
